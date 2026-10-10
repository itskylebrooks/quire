import { describe, expect, it } from 'vitest';

import { REDACTED, scrubBreadcrumb, scrubEvent, scrubUrl } from '@shared/lib/sentry-scrub';

describe('scrubUrl', () => {
  it('blanks credentials in links and leaves the rest', () => {
    expect(scrubUrl('https://quire.blog/email/unsubscribe?u=abc&s=digest&t=sig')).toBe(
      `https://quire.blog/email/unsubscribe?u=${encodeURIComponent(REDACTED)}&s=${encodeURIComponent(REDACTED)}&t=${encodeURIComponent(REDACTED)}`,
    );
    expect(scrubUrl('/write/123/preview?key=secretkey')).toBe(
      `/write/123/preview?key=${encodeURIComponent(REDACTED)}`,
    );
    expect(scrubUrl('/@mira/river?from=email')).toBe('/@mira/river?from=email');
    expect(scrubUrl('not a url, mira@quire.test')).toBe('not a url, [email]');
  });
});

describe('scrubEvent', () => {
  it('removes people, secrets and request bodies from an error report', () => {
    const event = scrubEvent({
      message: 'Could not send to mira@quire.test',
      user: { id: 'u1', email: 'mira@quire.test', ip_address: '1.2.3.4', username: 'mira' },
      request: {
        url: 'https://quire.blog/email/confirm?u=1&s=confirm&t=2',
        query_string: 'u=1&s=confirm&t=2',
        cookies: { 'sb-access-token': 'x' },
        data: { body: 'A private draft' },
        headers: {
          cookie: 'sb=x',
          authorization: 'Bearer y',
          'x-quire-post-link': 'hidden-slug',
          'x-forwarded-for': '1.2.3.4',
          referer: 'https://quire.blog/write/9/preview?key=k',
          'user-agent': 'Firefox',
        },
      },
      exception: {
        values: [
          {
            value: 'Bounce from lena@example.com',
            stacktrace: { frames: [{ vars: { post: 'A private draft' } }] },
          },
        ],
      },
      breadcrumbs: [{ message: 'tomas@quire.test signed in', data: { url: '/x?token=abc' } }],
      extra: { note: 'reply-to mira@quire.test' },
    });
    const text = JSON.stringify(event);
    expect(text).not.toMatch(/@quire\.test|@example\.com/);
    expect(text).not.toContain('A private draft');
    expect(text).not.toContain('Bearer');
    expect(text).not.toContain('hidden-slug');
    expect(text).not.toContain('1.2.3.4');
    expect(text).not.toMatch(/key=k\b|token=abc/);
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.request?.headers).toEqual({
      referer: `https://quire.blog/write/9/preview?key=${encodeURIComponent(REDACTED)}`,
      'user-agent': 'Firefox',
    });
  });

  it('cleans breadcrumbs on their own too', () => {
    expect(scrubBreadcrumb({ data: { from: '/a?t=x', to: '/b' } }).data).toEqual({
      from: `/a?t=${encodeURIComponent(REDACTED)}`,
      to: '/b',
    });
  });
});

describe('feedback people send', () => {
  it('keeps their words and cleans the page address', () => {
    const event = scrubEvent({
      contexts: {
        feedback: {
          message: 'The map on my post is broken, write me at me@example.com',
          url: 'https://quire.blog/email/unsubscribe?u=1b2c&s=posts&t=secret-token',
        },
      },
    });
    expect(event.contexts?.feedback?.message).toBe(
      'The map on my post is broken, write me at me@example.com',
    );
    expect(event.contexts?.feedback?.url).not.toContain('secret-token');
  });
});
