import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { allow } from '@shared/lib/rate-limit';

// Outside a request there are no headers, so every call counts against the same address.

describe('allow', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets a name through `limit` times a window, then refuses until it passes', async () => {
    const name = `test-${Date.now()}`;
    for (let i = 0; i < 3; i++) expect(await allow(name, 3, 1000)).toBe(true);
    expect(await allow(name, 3, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(await allow(name, 3, 1000)).toBe(true);
  });

  it('counts each name on its own', async () => {
    const stamp = Date.now();
    expect(await allow(`a-${stamp}`, 1, 1000)).toBe(true);
    expect(await allow(`a-${stamp}`, 1, 1000)).toBe(false);
    expect(await allow(`b-${stamp}`, 1, 1000)).toBe(true);
  });
});
