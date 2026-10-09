import { describe, expect, it } from 'vitest';

import { formatPostDate } from '@shared/lib/format-date';

describe('formatPostDate', () => {
  const now = new Date(Date.UTC(2026, 9, 6, 10)); // Oct 6, 10:00 UTC (12:00 in Berlin)

  it('labels today and yesterday', () => {
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 6, 1)), { now })).toBe('Today');
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 5, 23)), { now })).toBe('Yesterday');
  });

  it('uses day counts within a week', () => {
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 3)), { now })).toBe('3d');
  });

  it('falls back to a calendar date', () => {
    expect(formatPostDate(new Date(Date.UTC(2026, 8, 1, 12)), { now })).toBe('September 1, 2026');
  });

  it('counts days in the reader’s time zone', () => {
    // 22:30 UTC on Oct 5 is already 00:30 on Oct 6 in Berlin, but 18:30 on Oct 5 in New York.
    const lateNight = new Date(Date.UTC(2026, 9, 5, 22, 30));
    expect(formatPostDate(lateNight, { now })).toBe('Yesterday');
    expect(formatPostDate(lateNight, { now, timeZone: 'Europe/Berlin' })).toBe('Today');
    expect(formatPostDate(lateNight, { now, timeZone: 'America/New_York' })).toBe('Yesterday');
    // And a calendar date is that zone's date.
    const turnOfMonth = new Date(Date.UTC(2026, 8, 30, 23, 30));
    const later = new Date(Date.UTC(2026, 10, 1));
    expect(formatPostDate(turnOfMonth, { now: later, timeZone: 'Europe/Berlin' })).toBe(
      'October 1, 2026',
    );
    expect(formatPostDate(turnOfMonth, { now: later })).toBe('September 30, 2026');
  });

  it('speaks the reader’s language', () => {
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 6, 1)), { locale: 'de', now })).toBe('Heute');
  });
});
