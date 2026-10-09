import type { ReactionSummary } from '@features/posts/types';

/** Always offered, even at zero. Other emoji appear only while someone uses them. */
export const DEFAULT_REACTIONS = ['👍', '👎'] as const;

export function summarizeReactions(
  counts: Array<{ emoji: string; count: number }>,
  mine: Set<string>,
): ReactionSummary[] {
  const byEmoji = new Map<string, ReactionSummary>();
  for (const emoji of DEFAULT_REACTIONS) byEmoji.set(emoji, { emoji, count: 0, mine: false });
  for (const row of counts) {
    byEmoji.set(row.emoji, { emoji: row.emoji, count: row.count, mine: mine.has(row.emoji) });
  }
  // Defaults first, then the rest by popularity.
  const defaults = DEFAULT_REACTIONS.map((emoji) => byEmoji.get(emoji)!);
  const others = [...byEmoji.values()]
    .filter((entry) => !(DEFAULT_REACTIONS as readonly string[]).includes(entry.emoji))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);
  return [...defaults, ...others];
}
