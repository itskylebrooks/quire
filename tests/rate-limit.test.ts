import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withinRateLimit, withinRateLimitFor } from '@shared/lib/rate-limit';

describe('withinRateLimitFor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets a key through `limit` times a window, then refuses until it passes', () => {
    const key = `test:${Date.now()}`;
    for (let i = 0; i < 3; i++) expect(withinRateLimitFor(key, 3, 1000)).toBe(true);
    expect(withinRateLimitFor(key, 3, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(withinRateLimitFor(key, 3, 1000)).toBe(true);
  });

  it('counts each key on its own', () => {
    const stamp = Date.now();
    expect(withinRateLimitFor(`a:${stamp}`, 1, 1000)).toBe(true);
    expect(withinRateLimitFor(`a:${stamp}`, 1, 1000)).toBe(false);
    expect(withinRateLimitFor(`b:${stamp}`, 1, 1000)).toBe(true);
  });
});

describe('withinRateLimit', () => {
  it('limits nothing where no address is known (outside a request here)', async () => {
    for (let i = 0; i < 5; i++) expect(await withinRateLimit('nowhere', 1, 1000)).toBe(true);
  });
});
