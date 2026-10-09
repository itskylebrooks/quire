import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { verifyTurnstile } from '@features/turnstile/verify';

// Outside a request there's no language to answer in: errors come back as their keys.
vi.mock('next-intl/server', () => ({
  getTranslations: async () => Object.assign((key: string) => key, { has: () => true }),
  getLocale: async () => 'en',
}));

import { type TestUser, createUser, deleteUsers } from './support';

// The bot check on the subscribe box: off without a secret; with one, Cloudflare's answer
// decides, and no answer means no.

const PASS = '1x0000000000000000000000000000000AA'; // Cloudflare's own always-pass test secret.

/** Stand in for Cloudflare's siteverify. */
const cloudflare = (reply: unknown, status = 200) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(reply), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('the Turnstile check', () => {
  it('is off without a secret: nothing is asked and everything passes', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    const fetched = vi.spyOn(globalThis, 'fetch');
    expect(await verifyTurnstile(null, 'subscribe')).toBe(true);
    expect(await verifyTurnstile('anything', 'subscribe')).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('with a secret, asks Cloudflare and takes its answer for that action', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', PASS);
    const asked = cloudflare({ success: true, action: 'subscribe' });
    expect(await verifyTurnstile('token', 'subscribe', '203.0.113.9')).toBe(true);
    const body = asked.mock.calls[0]![1]!.body as URLSearchParams;
    expect(body.get('secret')).toBe(PASS);
    expect(body.get('response')).toBe('token');
    expect(body.get('remoteip')).toBe('203.0.113.9');
    expect(asked.mock.calls[0]![0]).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );

    cloudflare({ success: false, 'error-codes': ['invalid-input-response'] });
    expect(await verifyTurnstile('token', 'subscribe')).toBe(false);
    // A token made for another form doesn't do.
    cloudflare({ success: true, action: 'login' });
    expect(await verifyTurnstile('token', 'subscribe')).toBe(false);
  });

  it('says no without a token, or when Cloudflare is down', async () => {
    vi.stubEnv('TURNSTILE_SECRET_KEY', PASS);
    const asked = vi.spyOn(globalThis, 'fetch');
    expect(await verifyTurnstile(null, 'subscribe')).toBe(false);
    expect(await verifyTurnstile('', 'subscribe')).toBe(false);
    expect(asked).not.toHaveBeenCalled();
    cloudflare({}, 503);
    expect(await verifyTurnstile('token', 'subscribe')).toBe(false);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    expect(await verifyTurnstile('token', 'subscribe')).toBe(false);
  });
});

describe('the subscribe box', () => {
  let writer: TestUser;
  beforeAll(async () => {
    writer = await createUser('turnstile-writer');
  });
  afterAll(deleteUsers);

  it('sends nothing when the check fails, and goes on when it passes', async () => {
    const { subscribeByEmail } = await import('@features/email/subscribe-actions');
    vi.stubEnv('TURNSTILE_SECRET_KEY', PASS);
    const address = `turnstile-${Date.now().toString(36)}@e2e.quire.test`;

    cloudflare({ success: false });
    expect(await subscribeByEmail({ authorId: writer.id, email: address, token: 'bad' })).toEqual({
      ok: false,
      error: 'botCheck',
    });
    expect(await subscribeByEmail({ authorId: writer.id, email: address })).toEqual({
      ok: false,
      error: 'botCheck',
    });

    // Only the check is stood in for; the confirmation email goes out for real (to Mailpit).
    const asked = cloudflare({ success: true, action: 'subscribe' });
    const real = asked.getMockImplementation();
    asked.mockRestore();
    const once = vi.spyOn(globalThis, 'fetch');
    once.mockImplementationOnce(real!);
    expect(await subscribeByEmail({ authorId: writer.id, email: address, token: 'good' })).toEqual({
      ok: true,
    });
  });
});
