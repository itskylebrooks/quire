import { describe, expect, it } from 'vitest';

import { buildThreads, countComments } from '@features/comments/threads';
import type { Comment } from '@features/comments/types';

const author = { id: 'u', handle: 'u', displayName: 'U', bio: '', avatarUrl: null };
const comment = (id: number, parentId: number | null, minute: number, likes = 0): Comment => ({
  id,
  parentId,
  body: `c${id}`,
  deleted: false,
  blockedAuthor: false,
  moderation: 'visible',
  authorSuspended: false,
  mentions: {},
  createdAt: `2026-10-06T10:${String(minute).padStart(2, '0')}:00Z`,
  edited: false,
  likeCount: likes,
  likedByViewer: false,
  author,
});

describe('buildThreads', () => {
  const comments = [
    comment(1, null, 1, 0),
    comment(2, null, 2, 5),
    comment(3, 1, 4),
    comment(4, 1, 3),
  ];

  it('nests replies under their parent, oldest reply first', () => {
    const threads = buildThreads(comments, 'date');
    expect(threads.map((t) => t.id)).toEqual([1, 2]);
    expect(threads[0]!.replies.map((r) => r.id)).toEqual([4, 3]);
    expect(countComments(threads)).toBe(4);
  });

  it('sorts threads by likes when asked', () => {
    expect(buildThreads(comments, 'likes').map((t) => t.id)).toEqual([2, 1]);
  });

  it('keeps a deleted comment only while it has replies', () => {
    const gone = { ...comment(6, null, 1), deleted: true };
    expect(buildThreads([gone], 'date')).toEqual([]);
    const threads = buildThreads([gone, comment(7, 6, 2)], 'date');
    expect(threads.map((t) => t.id)).toEqual([6]);
    expect(countComments(threads)).toBe(1);
  });

  it('drops replies whose parent is missing', () => {
    expect(countComments(buildThreads([comment(5, 99, 1)], 'date'))).toBe(0);
  });
});
