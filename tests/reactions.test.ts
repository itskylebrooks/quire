import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ALL_REACTIONS,
  DEFAULT_REACTIONS,
  FEELING_REACTIONS,
  FUN_REACTIONS,
  isAllowedReaction,
} from '@features/reactions/emoji-list';
import { summarizeReactions } from '@features/reactions/summary';

import en from '../messages/en.json';

describe('summarizeReactions', () => {
  it('always lists the defaults, then other emoji by count', () => {
    const counts = [
      { emoji: '🔥', count: 1 },
      { emoji: '🎉', count: 2 },
      { emoji: '👍', count: 1 },
    ];
    expect(summarizeReactions(counts, new Set(['🔥', '🎉']))).toEqual([
      { emoji: '👍', count: 1, mine: false },
      { emoji: '❤️', count: 0, mine: false },
      { emoji: '🎉', count: 2, mine: true },
      { emoji: '🔥', count: 1, mine: true },
    ]);
  });

  it('still shows reactions from before the set', () => {
    const summary = summarizeReactions([{ emoji: '👎', count: 3 }], new Set());
    expect(summary.map((entry) => entry.emoji)).toEqual(['👍', '❤️', '👎']);
  });
});

describe('the reaction set', () => {
  it('is a like and a heart, twelve feelings and thirteen fun ones, none twice', () => {
    expect(DEFAULT_REACTIONS.map((choice) => choice.emoji)).toEqual(['👍', '❤️']);
    expect(FEELING_REACTIONS).toHaveLength(12);
    expect(FUN_REACTIONS).toHaveLength(13);
    expect(new Set(ALL_REACTIONS.map((choice) => choice.emoji)).size).toBe(27);
    expect(new Set(ALL_REACTIONS.map((choice) => choice.key)).size).toBe(27);
  });

  it('has nothing negative', () => {
    for (const emoji of ['👎', '😡', '❌']) expect(isAllowedReaction(emoji)).toBe(false);
  });

  it('has a name for every reaction', () => {
    expect(Object.keys(en.Reactions).sort()).toEqual(
      ALL_REACTIONS.map((choice) => choice.key).sort(),
    );
  });

  it('matches the list the database accepts', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261109000000_reaction_set.sql'),
      'utf8',
    );
    const list = sql.slice(sql.indexOf('emoji in ('));
    const inDatabase = [...list.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    expect(inDatabase).toEqual(ALL_REACTIONS.map((choice) => choice.emoji));
  });
});
