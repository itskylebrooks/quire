import type { Comment, CommentSort, CommentThread } from '@features/posts/types';

const byDate = (a: Comment, b: Comment) => a.createdAt.localeCompare(b.createdAt);
const byLikes = (a: Comment, b: Comment) => b.likeCount - a.likeCount || byDate(a, b);

/**
 * Group flat comments into top-level threads with their replies. Threads sort by date or
 * likes; replies always read oldest first. Replies whose parent is gone are dropped.
 */
export function buildThreads(comments: Comment[], sort: CommentSort): CommentThread[] {
  const threads = new Map<number, CommentThread>();
  for (const comment of comments) {
    if (comment.parentId === null) threads.set(comment.id, { ...comment, replies: [] });
  }
  for (const comment of comments) {
    if (comment.parentId !== null) threads.get(comment.parentId)?.replies.push(comment);
  }
  const list = [...threads.values()]
    // A deleted comment is only kept as a placeholder for its replies.
    .filter((thread) => !thread.deleted || thread.replies.length > 0)
    .sort(sort === 'likes' ? byLikes : byDate);
  for (const thread of list) thread.replies.sort(byDate);
  return list;
}

export const countComments = (threads: CommentThread[]) =>
  threads.reduce((total, thread) => total + (thread.deleted ? 0 : 1) + thread.replies.length, 0);
