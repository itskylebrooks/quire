import { describe, expect, it } from 'vitest';

import { summarizeReactions } from '@features/reactions/summary';

describe('summarizeReactions', () => {
  it('always lists the defaults, then other emoji by count', () => {
    const counts = [
      { emoji: '🔥', count: 1 },
      { emoji: '🎉', count: 2 },
      { emoji: '👍', count: 1 },
    ];
    expect(summarizeReactions(counts, new Set(['🔥', '🎉']))).toEqual([
      { emoji: '👍', count: 1, mine: false },
      { emoji: '👎', count: 0, mine: false },
      { emoji: '🎉', count: 2, mine: true },
      { emoji: '🔥', count: 1, mine: true },
    ]);
  });
});
