import type { Profile } from '@features/profiles/types';

export type Comment = {
  id: number;
  parentId: number | null;
  body: string;
  /** Blanked because its author deleted it while it had replies. */
  deleted: boolean;
  /** Written by someone the viewer blocked: shown collapsed, without its text. */
  blockedAuthor: boolean;
  /** Hidden by moderators (removed), or after reports until they look (pending). */
  moderation: 'visible' | 'pending' | 'removed';
  /** Its author is suspended: shown without its text. */
  authorSuspended: boolean;
  /**
   * The accounts @mentioned in the body, by the handle as written: their current handle, or
   * null for a deleted account (handles nobody had stay plain text).
   */
  mentions: Record<string, string | null>;
  createdAt: string;
  edited: boolean;
  likeCount: number;
  likedByViewer: boolean;
  author: Profile;
};

export type CommentThread = Comment & { replies: Comment[] };

export type CommentSort = 'date' | 'likes';
