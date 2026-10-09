/** The reader's time zone, as their browser reports it (set by TimeZoneSync). */
export const TIME_ZONE_COOKIE = 'quire-tz';

/** A time zone the platform knows (IANA names like "Europe/Berlin"). */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Which time zone to show dates in: the one the reader's browser reported, else the host's guess
 * from where the request came from (Vercel's x-vercel-ip-timezone), else UTC.
 */
export function pickTimeZone(cookie: string | undefined, guess: string | null): string {
  const reported = cookie ? safeDecode(cookie) : undefined;
  if (isTimeZone(reported)) return reported;
  if (isTimeZone(guess)) return guess;
  return 'UTC';
}

function safeDecode(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
