/**
 * The reactions Quire offers, and the only ones it accepts: a like and a heart on every post,
 * then feelings, then fun. Nothing negative, and no two that say the same thing. The database
 * holds the same list (`reaction_allowed`); change both together.
 */
export type ReactionChoice = {
  emoji: string;
  /** Key of its name in `Reactions` in the messages, which is also what a search matches. */
  key: string;
};

/** Always shown under a post, even at zero. */
export const DEFAULT_REACTIONS = [
  { emoji: '👍', key: 'like' },
  { emoji: '❤️', key: 'love' },
] as const satisfies readonly ReactionChoice[];

export const FEELING_REACTIONS: readonly ReactionChoice[] = [
  { emoji: '😂', key: 'funny' },
  { emoji: '🔥', key: 'fire' },
  { emoji: '😮', key: 'wow' },
  { emoji: '💡', key: 'learned' },
  { emoji: '🤔', key: 'thinking' },
  { emoji: '👏', key: 'wellDone' },
  { emoji: '🎉', key: 'congrats' },
  { emoji: '😍', key: 'beautiful' },
  { emoji: '🥹', key: 'touched' },
  { emoji: '😔', key: 'sad' },
  { emoji: '🫂', key: 'hugs' },
  { emoji: '🙏', key: 'thanks' },
];

export const FUN_REACTIONS: readonly ReactionChoice[] = [
  { emoji: '☕', key: 'coffee' },
  { emoji: '📚', key: 'books' },
  { emoji: '🍿', key: 'popcorn' },
  { emoji: '👀', key: 'eyes' },
  { emoji: '😎', key: 'cool' },
  { emoji: '🚀', key: 'rocket' },
  { emoji: '✨', key: 'sparkles' },
  { emoji: '🌊', key: 'sea' },
  { emoji: '🌱', key: 'growing' },
  { emoji: '🎵', key: 'music' },
  { emoji: '🤘', key: 'rock' },
  { emoji: '⚡', key: 'lightning' },
  { emoji: '🦄', key: 'unicorn' },
];

export const ALL_REACTIONS: readonly ReactionChoice[] = [
  ...DEFAULT_REACTIONS,
  ...FEELING_REACTIONS,
  ...FUN_REACTIONS,
];

const ALLOWED = new Set(ALL_REACTIONS.map((choice) => choice.emoji));

/** Whether a reaction can still be added. Older posts may show others, which can only be removed. */
export function isAllowedReaction(emoji: string): boolean {
  return ALLOWED.has(emoji);
}

export function reactionKey(emoji: string): string | undefined {
  return ALL_REACTIONS.find((choice) => choice.emoji === emoji)?.key;
}
