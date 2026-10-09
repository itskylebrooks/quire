import { describe, expect, it } from 'vitest';

import { isBot, viewerKey } from '@features/article/viewer-key';

describe('viewerKey', () => {
  const base = { ip: '203.0.113.7', userAgent: 'Mozilla/5.0', secret: 's3cret' };

  it('uses the account when signed in', () => {
    expect(viewerKey({ ...base, userId: 'abc' })).toBe('u:abc');
  });

  it('hashes signed-out readers without exposing the address', () => {
    const key = viewerKey({ ...base, userId: null });
    expect(key).toMatch(/^a:[0-9a-f]{40}$/);
    expect(key).not.toContain('203.0.113.7');
    expect(viewerKey({ ...base, userId: null })).toBe(key);
    expect(viewerKey({ ...base, ip: '203.0.113.8', userId: null })).not.toBe(key);
    expect(viewerKey({ ...base, secret: 'other', userId: null })).not.toBe(key);
  });
});

describe('isBot', () => {
  it('recognizes crawlers and previews', () => {
    expect(isBot('Googlebot/2.1')).toBe(true);
    expect(isBot('TelegramBot (like TwitterBot)')).toBe(true);
    expect(isBot('')).toBe(true);
    expect(isBot('Mozilla/5.0 (Macintosh) Safari/605')).toBe(false);
  });
});
