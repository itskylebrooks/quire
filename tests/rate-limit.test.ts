import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { allow, allowFor } from '@shared/lib/rate-limit';

describe('allowFor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets a key through `limit` times a window, then refuses until it passes', () => {
    const key = `test:${Date.now()}`;
    for (let i = 0; i < 3; i++) expect(allowFor(key, 3, 1000)).toBe(true);
    expect(allowFor(key, 3, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(allowFor(key, 3, 1000)).toBe(true);
  });

  it('counts each key on its own', () => {
    const stamp = Date.now();
    expect(allowFor(`a:${stamp}`, 1, 1000)).toBe(true);
    expect(allowFor(`a:${stamp}`, 1, 1000)).toBe(false);
    expect(allowFor(`b:${stamp}`, 1, 1000)).toBe(true);
  });
});

describe('allow', () => {
  it('limits nothing where no address is known (outside a request here)', async () => {
    for (let i = 0; i < 5; i++) expect(await allow('nowhere', 1, 1000)).toBe(true);
  });
});
