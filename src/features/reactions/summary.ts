import type { ReactionSummary } from '@features/posts/types';

import { DEFAULT_REACTIONS } from './emoji-list';

const DEFAULT_EMOJI: readonly string[] = DEFAULT_REACTIONS.map((choice) => choice.emoji);

/** Whether the bar shows this emoji even at zero. */
export function isDefaultReaction(emoji: string): boolean {
  return DEFAULT_EMOJI.includes(emoji);
}

export function summarizeReactions(
  counts: Array<{ emoji: string; count: number }>,
  mine: Set<string>,
): ReactionSummary[] {
  const byEmoji = new Map<string, ReactionSummary>();
  for (const emoji of DEFAULT_EMOJI) byEmoji.set(emoji, { emoji, count: 0, mine: false });
  for (const row of counts) {
    byEmoji.set(row.emoji, { emoji: row.emoji, count: row.count, mine: mine.has(row.emoji) });
  }
  // Defaults first, then the rest by popularity.
  const defaults = DEFAULT_EMOJI.map((emoji) => byEmoji.get(emoji)!);
  const others = [...byEmoji.values()]
    .filter((entry) => !isDefaultReaction(entry.emoji))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);
  return [...defaults, ...others];
}
