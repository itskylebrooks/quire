/** One emoji on a post: how many reacted with it, and whether the reader did. */
export type ReactionSummary = {
  emoji: string;
  count: number;
  mine: boolean;
};
