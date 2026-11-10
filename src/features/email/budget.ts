/**
 * How many emails Quire's sender may send a day (UTC), from EMAIL_DAILY_LIMIT. Unset, it's
 * 1,500: a month of that (about 46,500) stays inside Resend Pro's 50,000 with room for sign-in
 * codes, which Supabase Auth sends through the same account and which don't count here. 0 means
 * no budget (docs/email.md).
 */
export const DEFAULT_DAILY_LIMIT = 1500;

export function dailyLimit(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return DEFAULT_DAILY_LIMIT;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_DAILY_LIMIT;
}
