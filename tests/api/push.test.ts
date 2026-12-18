import { execFileSync } from 'node:child_process';
import { createECDH, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import * as ece from 'http_ece';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { dispatchPush } from '@features/push/dispatch';

import { type TestUser, admin, createPost, createUser, deleteUsers } from './support';

// The whole delivery path, end to end: real notifications, the real sender, real encryption,
// delivered to a fake push service on this machine (which decrypts what it receives).

type Received = { path: string; headers: IncomingHttpHeaders; body: Buffer };
const received: Received[] = [];
const goneDevices = new Set<string>();
let server: Server;
let base = '';

/** A browser-like device: its own key pair and auth secret, like PushManager makes. */
function device(name: string) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    path: `/push/${name}-${Date.now().toString(36)}`,
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: auth.toString('base64url'),
    open: (body: Buffer) =>
      JSON.parse(
        ece.decrypt(body, { version: 'aes128gcm', privateKey: ecdh, authSecret: auth }).toString(),
      ) as {
        title: string;
        body: string;
        url: string;
        tag: string;
      },
  };
}

async function addDevice(user: TestUser, dev: ReturnType<typeof device>) {
  // Straight into the table (as the service role): the registering function only accepts real
  // push services, and this one lives on localhost.
  const { error } = await admin()
    .from('push_subscriptions')
    .insert({
      user_id: user.id,
      endpoint: `${base}${dev.path}`,
      p256dh: dev.p256dh,
      auth: dev.auth,
    });
  if (error) throw error;
}

let writer: TestUser;
let reader: TestUser;
let moderator: TestUser;
const writerPhone = device('writer-phone');

beforeAll(async () => {
  process.env.PUSH_ALLOW_LOCAL_ENDPOINTS = '1';
  // Push services speak HTTPS only: a throwaway certificate for 127.0.0.1, trusted by this
  // test process alone.
  const dir = mkdtempSync(join(tmpdir(), 'quire-push-'));
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      join(dir, 'key.pem'),
      '-out',
      join(dir, 'cert.pem'),
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );
  const cert = readFileSync(join(dir, 'cert.pem'));
  https.globalAgent.options.ca = cert;
  server = https.createServer(
    { key: readFileSync(join(dir, 'key.pem')), cert },
    (request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        received.push({
          path: request.url ?? '',
          headers: request.headers,
          body: Buffer.concat(chunks),
        });
        response.statusCode = goneDevices.has(request.url ?? '') ? 410 : 201;
        response.end();
      });
    },
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;

  writer = await createUser('push-writer');
  reader = await createUser('push-reader');
  moderator = await createUser('push-mod');
  await admin().from('moderators').insert({ user_id: moderator.id });
  await addDevice(writer, writerPhone);
  // Anything already waiting in this database isn't part of these tests.
  await dispatchPush({ limit: 500 });
});

beforeEach(() => {
  received.length = 0;
});

afterAll(async () => {
  delete process.env.PUSH_ALLOW_LOCAL_ENDPOINTS;
  await deleteUsers();
  await new Promise((resolve) => server.close(resolve));
});

const deliveriesTo = (dev: ReturnType<typeof device>) =>
  received.filter((entry) => entry.path === dev.path);

describe('delivery', () => {
  it("pushes a new follower to the writer's device, encrypted and signed", async () => {
    await reader.client.from('follows').insert({ follower_id: reader.id, followee_id: writer.id });
    const result = await dispatchPush();
    expect(result.sent).toBeGreaterThanOrEqual(1);

    const [delivery] = deliveriesTo(writerPhone);
    expect(delivery).toBeDefined();
    expect(delivery!.headers['content-encoding']).toBe('aes128gcm');
    expect(delivery!.headers.authorization).toMatch(/^vapid t=.+, k=.+$/);
    expect(Number(delivery!.headers.ttl)).toBeGreaterThan(0);
    expect(writerPhone.open(delivery!.body)).toEqual({
      title: `@${reader.handle}`,
      body: 'started following you',
      url: `/@${reader.handle}`,
      tag: `follow:${reader.handle}`,
    });
  });

  it('sends each notification once, however often the sender runs', async () => {
    await dispatchPush();
    await dispatchPush();
    expect(deliveriesTo(writerPhone)).toHaveLength(0);
  });

  it('never includes what someone wrote', async () => {
    const post = await createPost(writer, `push-post-${Date.now().toString(36)}`);
    await reader.client
      .from('comments')
      .insert({ post_id: post, author_id: reader.id, body: 'A private thought' });
    await dispatchPush();
    const [delivery] = deliveriesTo(writerPhone);
    const message = writerPhone.open(delivery!.body);
    expect(message.body).toMatch(/^commented on “Post push-post-/);
    expect(JSON.stringify(message)).not.toContain('A private thought');
    expect(message.url).toMatch(new RegExp(`^/@${writer.handle}/push-post-.+#c_\\d+$`));
  });

  it('respects what people chose, but moderation notices always go', async () => {
    await writer.client.from('profiles').update({ push_kinds: [] }).eq('id', writer.id);
    const post = await createPost(writer, `push-quiet-${Date.now().toString(36)}`);
    await reader.client
      .from('reactions')
      .insert({ post_id: post, user_id: reader.id, emoji: '🔥' });
    await dispatchPush();
    expect(deliveriesTo(writerPhone)).toHaveLength(0);

    await moderator.client.rpc('moderate_post', { p_post: post, p_hide: true, p_reason: 'Test' });
    await dispatchPush();
    const [delivery] = deliveriesTo(writerPhone);
    expect(writerPhone.open(delivery!.body)).toMatchObject({
      title: 'Quire',
      body: expect.stringMatching(/^Moderators hid your post/),
    });
    await writer.client
      .from('profiles')
      .update({ push_kinds: ['follow', 'comment'] })
      .eq('id', writer.id);
  });

  it('skips notifications that were already read', async () => {
    const other = await createUser('push-follower');
    await other.client.from('follows').insert({ follower_id: other.id, followee_id: writer.id });
    await writer.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('actor_id', other.id);
    await dispatchPush();
    expect(deliveriesTo(writerPhone)).toHaveLength(0);
  });

  it('reaches every device someone has, and forgets devices the push service has dropped', async () => {
    const laptop = device('writer-laptop');
    const oldTablet = device('writer-old-tablet');
    await addDevice(writer, laptop);
    await addDevice(writer, oldTablet);
    goneDevices.add(oldTablet.path);

    const fan = await createUser('push-fan');
    await fan.client.from('follows').insert({ follower_id: fan.id, followee_id: writer.id });
    const result = await dispatchPush();

    expect(deliveriesTo(writerPhone)).toHaveLength(1);
    expect(deliveriesTo(laptop)).toHaveLength(1);
    expect(result.removed).toBe(1);
    const { data } = await admin()
      .from('push_subscriptions')
      .select('endpoint')
      .eq('user_id', writer.id);
    expect(data?.map((row) => row.endpoint)).not.toContain(`${base}${oldTablet.path}`);
  });

  it("never contacts an address that isn't a push service", async () => {
    await admin().from('push_subscriptions').insert({
      user_id: writer.id,
      endpoint: 'http://169.254.169.254/latest/meta-data/',
      p256dh: writerPhone.p256dh,
      auth: writerPhone.auth,
    });
    const another = await createUser('push-another');
    await another.client
      .from('follows')
      .insert({ follower_id: another.id, followee_id: writer.id });
    const started = Date.now();
    const result = await dispatchPush();
    expect(result.failed).toBeGreaterThanOrEqual(1);
    expect(Date.now() - started).toBeLessThan(5_000); // refused, not attempted and timed out
  });
});

describe('devices through the API', () => {
  it("can't be registered for anything but a push service", async () => {
    const { error } = await reader.client.rpc('register_push_subscription', {
      p_endpoint: `${base}/push/sneaky`,
      p_p256dh: writerPhone.p256dh,
      p_auth: writerPhone.auth,
    });
    expect(error?.code).toBe('22023');
  });

  it('are private to their owner', async () => {
    const { data } = await reader.client
      .from('push_subscriptions')
      .select('endpoint')
      .eq('user_id', writer.id);
    expect(data).toEqual([]);
  });
});
