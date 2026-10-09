const DAY_MS = 24 * 60 * 60 * 1000;

const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The calendar day a moment falls on in a time zone, as a day count (for differences). */
function dayNumber(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / DAY_MS;
}

/**
 * Short relative date for post bylines: "Today", "Yesterday", "3d", or a calendar date. Days are
 * the reader's (`timeZone`, from next-intl's useTimeZone/getTimeZone): a post from 00:30 in
 * Berlin is "Today" there, though it's still yesterday in UTC.
 */
export function formatPostDate(
  date: Date,
  {
    locale = 'en',
    timeZone = 'UTC',
    now = new Date(),
  }: { locale?: string; timeZone?: string; now?: Date } = {},
): string {
  const days = dayNumber(now, timeZone) - dayNumber(date, timeZone);

  if (days <= 1) {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    return capitalize(relative.format(-Math.max(days, 0), 'day'), locale);
  }
  if (days < 7) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'day',
      unitDisplay: 'narrow',
    }).format(days);
  }
  return date.toLocaleDateString(locale, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  });
}
