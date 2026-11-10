import { describe, expect, it } from 'vitest';

import { DEFAULT_DAILY_LIMIT, dailyLimit } from '../src/features/email/budget';

describe('the daily email budget', () => {
  it('fits Resend’s free plan when unset', () => {
    expect(dailyLimit(undefined)).toBe(DEFAULT_DAILY_LIMIT);
    expect(dailyLimit('')).toBe(DEFAULT_DAILY_LIMIT);
    expect(DEFAULT_DAILY_LIMIT).toBeLessThan(100);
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
