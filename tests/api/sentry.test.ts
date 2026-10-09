import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';

import * as Sentry from '@sentry/nextjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sentryOptions } from '@shared/lib/sentry-options';

// The real Sentry SDK with Quire's options, reporting to a fake Sentry on this machine: what
// would leave the server, exactly as Sentry would receive it.

const received: string[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      received.push(
        (request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString(),
      );
      response.statusCode = 200;
      response.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  Sentry.init(sentryOptions(`http://publickey@127.0.0.1:${port}/1`));
});

afterAll(async () => {
  await Sentry.close(2000);
  await new Promise((resolve) => server.close(resolve));
});

describe('error reports', () => {
  it('arrive, without emails, tokens, cookies or text people wrote', async () => {
    // Made at runtime, so they appear in the report only if Quire's data leaks into it (the
    // report also carries a few lines of source code around the error, including this file's).
    const random = () => crypto.randomUUID().slice(0, 8);
    const email = `${random()}@${random()}.test`;
    const ip = `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 250)).join('.')}`;
    const cookie = `sb-${random()}`;
    const signature = random();
    const draft = `draft-${random()}`;
    Sentry.withScope((scope) => {
      scope.setUser({ id: 'user-1', email, ip_address: ip });
      scope.addEventProcessor((event) => ({
        ...event,
        request: {
          url: `https://quire.blog/email/unsubscribe?u=user-1&s=digest&t=${signature}`,
          headers: { cookie: `${cookie}=secret`, 'user-agent': 'Firefox' },
          data: draft,
        },
      }));
      Sentry.captureException(new Error(`Could not email ${email}`));
    });
    expect(await Sentry.flush(5000)).toBe(true);

    const report = received.join('\n');
    expect(report).toContain('Could not email [email]');
    expect(report).toContain('user-1');
    for (const secret of [email, ip, cookie, signature, draft]) {
      expect(report, secret).not.toContain(secret);
    }
  });
});
