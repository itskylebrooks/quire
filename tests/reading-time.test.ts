import { describe, expect, it } from 'vitest';

import { readingMinutes, updatedAt } from '@features/posts/reading-time';

describe('readingMinutes', () => {
  it('rounds to whole minutes, at least one', () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(100)).toBe(1);
    expect(readingMinutes(440)).toBe(2);
    expect(readingMinutes(2200)).toBe(10);
  });
});

describe('updatedAt', () => {
  const live = '2026-10-01T10:00:00Z';
  it('ignores quick fixes right after publishing', () => {
    expect(updatedAt(live, '2026-10-01T10:05:00Z')).toBeNull();
  });
  it('shows later edits', () => {
    expect(updatedAt(live, '2026-10-03T09:00:00Z')).toBe('2026-10-03T09:00:00Z');
  });
  it('needs both dates', () => {
    expect(updatedAt(null, '2026-10-03T09:00:00Z')).toBeNull();
    expect(updatedAt(live, null)).toBeNull();
  });
});
