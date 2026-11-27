/** Kinds people choose whether to get pushed, grouped as Settings shows them (labels: Push.groups). */
export const PUSH_GROUPS = [
  { kinds: ['comment', 'reply'], label: 'comments' },
  { kinds: ['mention'], label: 'mentions' },
  { kinds: ['follow', 'friend_request', 'friend_accepted'], label: 'followers' },
  { kinds: ['repost'], label: 'recommendations' },
  { kinds: ['new_post'], label: 'newPosts' },
  { kinds: ['reaction', 'comment_like'], label: 'reactions' },
  { kinds: ['message'], label: 'messages' },
] as const;

export type PushKind = (typeof PUSH_GROUPS)[number]['kinds'][number];

export const PUSH_KINDS: PushKind[] = PUSH_GROUPS.flatMap((group) => [...group.kinds]);

/** Notices from moderators always go out (not a choice). */
export const isModerationNotice = (kind: string) =>
  /^(post|comment|message|account)_(hidden|restored|pending|removed|suspended)$/.test(kind);
