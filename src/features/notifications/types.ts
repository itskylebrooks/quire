import type { Profile } from '@features/profiles/types';

/** Kinds the app knows how to show. The database accepts others; they are skipped. */
export const NOTIFICATION_KINDS = [
  'follow',
  'comment',
  'reply',
  'mention',
  'new_post',
  'repost',
  'post_hidden',
  'post_restored',
  'post_pending',
  'comment_removed',
  'comment_restored',
  'comment_pending',
  'account_suspended',
  'account_restored',
  'report_resolved',
  'report_dismissed',
  'reaction',
  'comment_like',
  'friend_request',
  'friend_accepted',
  'message_removed',
  'message_restored',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationPost = { slug: string; title: string; authorHandle: string };

/** The inbox's tabs. Moderation notices, recommendations and new posts appear under All only. */
export const NOTIFICATION_TABS = ['all', 'comments', 'likes', 'follows'] as const;
export type NotificationTab = (typeof NOTIFICATION_TABS)[number];

/** Kinds that don't count towards the bell's number: nice to see, nothing to answer. */
export const QUIET_KINDS = ['reaction', 'comment_like'] as const;
/** Kinds the bell never shows: a message's notice exists for push and email, Messages has its own dot. */
export const HIDDEN_KINDS = ['message'] as const;

/**
 * One inbox entry. Likes, recommendations and follows of the same thing on the same day are grouped:
 * `actor` is the newest person, `second` the one before, `actorCount` everyone.
 */
export type AppNotification = {
  id: number;
  kind: NotificationKind;
  createdAt: string;
  unread: boolean;
  actor: Profile;
  second: Profile | null;
  actorCount: number;
  /** Every emoji in a grouped reaction, once each. */
  emojis: string[];
  post: NotificationPost | null;
  commentId: number | null;
  /** First words of the comment, for comment and reply notifications. */
  commentSnippet: string | null;
  emoji: string | null;
  /** For moderation notices: the moderator's reason. */
  reason: string | null;
  /** For moderation notices: the Content rule the decision rests on. */
  rule: string | null;
  /** For report outcomes: what the report was about (post, comment, profile). */
  target: string | null;
  /**
   * For a post or comment held by the automatic link check (not by reports): the site of the
   * link it flagged, '' if unknown. Null otherwise.
   */
  heldSite: string | null;
  /** A friend request from someone who joined through the recipient's invite link. */
  invited: boolean;
};

/** Notices from Quire's moderators (no person is shown as the sender). */
export const isModerationKind = (kind: NotificationKind) =>
  /^(post|comment|message|account)_(hidden|restored|pending|removed|suspended)$/.test(kind);

/** Notices that restrict the recipient: they carry a statement of reasons and how to appeal. */
export const isRestrictionKind = (kind: NotificationKind) =>
  kind === 'post_hidden' ||
  kind === 'comment_removed' ||
  kind === 'message_removed' ||
  kind === 'account_suspended';

/** The outcome of a report the recipient sent. */
export const isReportOutcome = (kind: NotificationKind) => kind.startsWith('report_');

/** Anything that comes from Quire rather than from a person. */
export const isQuireNotice = (kind: NotificationKind) =>
  isModerationKind(kind) || isReportOutcome(kind);

export const isKnownKind = (kind: string): kind is NotificationKind =>
  (NOTIFICATION_KINDS as readonly string[]).includes(kind);
