import { describe, expect, it } from 'vitest';

import { DEFAULT_DAILY_LIMIT, dailyLimit } from '../src/features/email/budget';

describe('the daily email budget', () => {
  it('keeps a month inside Resend Pro when unset, with room for sign-in codes', () => {
    expect(dailyLimit(undefined)).toBe(DEFAULT_DAILY_LIMIT);
    expect(dailyLimit('')).toBe(DEFAULT_DAILY_LIMIT);
    expect(DEFAULT_DAILY_LIMIT * 31).toBeLessThanOrEqual(50_000 - 3_000);
  });

  it('takes a whole number, and 0 for no budget', () => {
    expect(dailyLimit('2500')).toBe(2500);
    expect(dailyLimit(' 40 ')).toBe(40);
    expect(dailyLimit('0')).toBe(0);
  });

  it('falls back to the default on anything else', () => {
    expect(dailyLimit('-5')).toBe(DEFAULT_DAILY_LIMIT);
    expect(dailyLimit('1.5')).toBe(DEFAULT_DAILY_LIMIT);
    expect(dailyLimit('lots')).toBe(DEFAULT_DAILY_LIMIT);
  });
});
