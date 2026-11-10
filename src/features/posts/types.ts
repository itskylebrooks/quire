import type { JSONContent } from '@tiptap/core';

import type { Profile } from '@features/profiles/types';
import type { Topic } from '@features/topics/types';

export type BlogSettings = {
  /** Where else to find the writer: up to five web addresses, shown under the bio. */
  links: string[];
  showSections: boolean;
  notifyNewPosts: boolean;
  /** Search engines may list the blog (AI crawlers never may). */
  searchable: boolean;
  /** Others may see who follows the writer and whom they follow (the numbers always show). */
  showFollows: boolean;
};

export type ProfileStats = {
  followers: number;
  following: number;
  posts: number;
};

export type Section = {
  id: string;
  slug: string;
  title: string;
  /** Who sees it: everyone, or the writer's friends (its posts may still be public). */
  audience: 'public' | 'friends';
};

export type Blog = {
  profile: Profile;
  settings: BlogSettings;
  stats: ProfileStats;
  sections: Section[];
};

export type PostStatus = 'draft' | 'published' | 'scheduled';

/** Who a post is for: everyone, or the people on the writer's friends list. */
export type PostAudience = 'public' | 'friends';

export type OwnerList = 'drafts' | 'scheduled' | 'moderated';

/** One photo as a carousel shows it. */
export type CarouselPhoto = {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
  srcSet: string | undefined;
  /** A few pixels of it, shown blurred while it loads (a PNG data address). */
  preview?: string;
  /** Where it sits in a frame it fills (percentages); set only when the post crops to a shape. */
  focus?: { x: number; y: number };
};

/** Photo posts: every photo, the frame shape they share, and the one description. */
export type PostPhotos = {
  items: CarouselPhoto[];
  /** Width over height of the carousel frame (see carouselRatio). */
  ratio: number;
  /** Whether the photos fill the frame, cropped (a shape chosen for the post), or show whole. */
  fill: boolean;
  /** The description as plain text (checks, previews, emails). */
  description: string;
  /** The description as written: paragraphs, lists and marks (no other blocks in a photo post). */
  body: JSONContent;
  count: number;
};

export type PostFormat = 'text' | 'photo';

export type PostSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  format: PostFormat;
  audience: PostAudience;
  /** Set for photo posts. */
  photos: PostPhotos | null;
  /** A short text post's whole text (shown in full in feeds); null for articles. */
  fullText: string | null;
  status: PostStatus;
  pinned: boolean;
  pinColor: string | null;
  /** When the post went (or goes) live; null for drafts. */
  liveAt: string | null;
  /** Only for the post's author; views are private to them. */
  viewCount: number | null;
  readingMinutes: number;
  /** Words in the post's text, for how long a read takes. */
  wordCount: number;
  /** Last change to the live title or text (set by the database); null if never edited. */
  editedAt: string | null;
  commentCount: number;
  reactionCount: number;
  /**
   * The reactions by emoji, with the reader's own marked, for the bar on a card; null when the
   * writer turned reactions off on this post.
   */
  reactions: ReactionSummary[] | null;
  /** On the reader's Read later list; null on their own posts (nothing to put aside). */
  saved: boolean | null;
  author: Profile;
  topics: Topic[];
  /**
   * In Following: the people you follow who recommend it (newest first, up to two named), how
   * many in all, and the newest note one of them added.
   */
  recommended?: { by: Profile[]; count: number; note: { by: Profile; text: string } | null };
  /** In For you: why this post was picked. */
  because?: FeedReason;
  /** Unique within a feed, where the same post can appear as itself and as a repost. */
  feedKey?: string;
};

/** Why For you picked a post (blogs you follow need no explanation). */
export type FeedReason =
  | { kind: 'friends'; user: Profile; did: 'reacted' | 'commented' | 'reposted' }
  | { kind: 'topic'; topic: Topic }
  | { kind: 'popular' };

export type { PublishSettings } from './schema';
import type { PublishSettings } from './schema';

export type Post = PostSummary & {
  content: JSONContent;
  settings: PublishSettings;
  /** Only ever set for the author: readers can't open a moderated post at all. */
  moderation?: { state: 'pending' | 'removed'; reason: string; rule: string };
  /** The writer lets search engines list their blog. */
  authorSearchable: boolean;
};

/** A post as its author edits it: pending edits win over the live version. */
export type EditablePost = {
  id: string;
  format: PostFormat;
  audience: PostAudience;
  status: PostStatus;
  title: string;
  content: JSONContent;
  hasPendingEdits: boolean;
  /** The preview key the author shared, if any. */
  /** Autosave's optimistic-concurrency token; see editVersion in queries.ts. */
  version: string;
  settings: PublishSettings;
  author: Profile;
};

export type ReactionSummary = {
  emoji: string;
  count: number;
  mine: boolean;
};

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

export type FeedTab = 'following' | 'topics' | 'trending';
