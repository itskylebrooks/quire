/** Kinds people choose whether to get pushed, grouped as Settings shows them (labels: Push.groups). */
export const PUSH_GROUPS = [
  { kinds: ['comment', 'reply'], label: 'comments' },
  { kinds: ['mention'], label: 'mentions' },
  { kinds: ['follow', 'friend_request', 'friend_accepted'], label: 'followers' },
  { kinds: ['repost'], label: 'reposts' },
  { kinds: ['new_post'], label: 'newPosts' },
  { kinds: ['reaction', 'comment_like'], label: 'reactions' },
  { kinds: ['message'], label: 'messages' },
] as const;

export type PushKind = (typeof PUSH_GROUPS)[number]['kinds'][number];

export const PUSH_KINDS: PushKind[] = PUSH_GROUPS.flatMap((group) => [...group.kinds]);

export const DEFAULT_PUSH_KINDS: PushKind[] = [
  'comment',
  'reply',
  'mention',
  'follow',
  'friend_request',
  'friend_accepted',
  'repost',
  'new_post',
  'message',
];

/** Notices from moderators always go out (not a choice). */
export const isModerationNotice = (kind: string) =>
  /^(post|comment|account)_(hidden|restored|pending|removed|suspended)$/.test(kind);
