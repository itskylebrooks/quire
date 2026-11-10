/**
 * How many emails Quire's sender may send a day (UTC), from EMAIL_DAILY_LIMIT. Unset, it's 90:
 * Resend's free plan allows 100 a day, and the rest is room for the contact form. 0 means no
 * budget. Sign-in codes are sent by Supabase Auth and don't count (docs/email.md).
 */
export const DEFAULT_DAILY_LIMIT = 90;

export function dailyLimit(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return DEFAULT_DAILY_LIMIT;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_DAILY_LIMIT;
}
