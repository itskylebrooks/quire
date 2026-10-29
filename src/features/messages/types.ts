import type { Profile } from '@features/profiles/types';

/** A message is plain text, this long at most (the database holds to it too). */
export const MESSAGE_MAX = 2000;

/** How many messages a thread shows at a time, and how many more each "Earlier" brings. */
export const THREAD_PAGE = 50;

/** What a reply answers, as its quote shows it. */
export type QuotedMessage = { id: number; senderId: string; body: string; removed: boolean };

export type Message = {
  id: number;
  senderId: string;
  /** Empty once moderators removed it. */
  body: string;
  removed: boolean;
  createdAt: string;
  /** The message this one answers, if it's a reply (null too once that one is gone). */
  replyTo: QuotedMessage | null;
};

/** One row of the Messages list: the friend, the last line, whether there's something new. */
export type ConversationSummary = {
  id: string;
  other: Profile;
  lastAt: string;
  lastBody: string;
  lastMine: boolean;
  lastRemoved: boolean;
  unread: boolean;
};

export const conversationPath = (handle: string) => `/messages/${handle}`;
