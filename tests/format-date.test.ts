import { describe, expect, it } from 'vitest';

import { formatPostDate } from '@shared/lib/format-date';

describe('formatPostDate', () => {
  const now = new Date(2026, 9, 6, 12);

  it('labels today and yesterday', () => {
    expect(formatPostDate(new Date(2026, 9, 6, 1), 'en', now)).toBe('Today');
    expect(formatPostDate(new Date(2026, 9, 5, 23), 'en', now)).toBe('Yesterday');
  });

  it('uses day counts within a week', () => {
    expect(formatPostDate(new Date(2026, 9, 3), 'en', now)).toBe('3d');
  });

  it('falls back to a calendar date', () => {
    expect(formatPostDate(new Date(2026, 8, 1), 'en', now)).toBe('September 1, 2026');
  });
});
