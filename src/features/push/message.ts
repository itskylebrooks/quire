import { createTranslator } from 'next-intl';

import { postPath } from '@shared/lib/paths';

import en from '../../../messages/en.json';

/** What a push says. Short on purpose: it travels through the browser vendor's servers. */
export type PushMessage = { title: string; body: string; url: string; tag: string };

export type PushSource = {
  kind: string;
  actor: { handle: string; displayName: string } | null;
  post: { slug: string; title: string; authorHandle: string } | null;
  commentId: number | null;
  emoji: string | null;
  postId: string | null;
  /** A friend request from someone who joined through the recipient's invite link. */
  invited?: boolean;
  /** Held by the automatic link check rather than after reports (post_pending, comment_pending). */
  held?: boolean;
};

const shorten = (text: string, max = 80) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** Translates PushMessages keys; English unless the recipient chose another language. */
export type PushTranslate = (key: string, values?: Record<string, string>) => string;

const english = createTranslator({
  locale: 'en',
  messages: en,
  namespace: 'PushMessages',
}) as unknown as PushTranslate;

const PER_POST = ['new_post', 'repost', 'reaction', 'post_hidden', 'post_pending', 'post_restored'];
const PER_COMMENT = [
  'comment',
  'reply',
  'mention',
  'comment_like',
  'comment_removed',
  'comment_pending',
  'comment_restored',
];
const FROM_QUIRE = /^(post|comment|message|account|report)_/;

/** The message for a notification, or null for kinds that are never pushed. */
export function pushMessage(source: PushSource, t: PushTranslate = english): PushMessage | null {
  const who = source.actor ? source.actor.displayName || `@${source.actor.handle}` : t('someone');
  const title = shorten(source.post?.title || t('untitled'));
  const postUrl = source.post
    ? postPath(source.post.authorHandle, source.post.slug)
    : '/notifications';
  const commentUrl = source.commentId ? `${postUrl}#c_${source.commentId}` : postUrl;
  const on = (key: string | number | null | undefined) => `${source.kind}:${key ?? ''}`;
  const message = (body: string, url: string, tag: string) => ({
    title: FROM_QUIRE.test(source.kind) ? 'Quire' : who,
    body: body.replace(/\s{2,}/g, ' '),
    url,
    tag,
  });

  if (['follow', 'friend_request', 'friend_accepted'].includes(source.kind)) {
    return message(
      t(source.kind === 'friend_request' && source.invited ? 'friendRequestInvited' : source.kind),
      source.actor ? `/@${source.actor.handle}` : '/notifications',
      on(source.actor?.handle),
    );
  }
  // One per conversation while it stays unread; a newer one replaces it on the device.
  if (source.kind === 'message') {
    return message(
      t('message'),
      source.actor ? `/messages/${source.actor.handle}` : '/messages',
      on(source.actor?.handle),
    );
  }
  if (source.kind === 'account_suspended' || source.kind === 'account_restored') {
    return message(t(source.kind), '/settings', 'account');
  }
  // A message removed or restored by moderators: says no more than that, and leads to Messages.
  if (source.kind === 'message_removed' || source.kind === 'message_restored') {
    return message(t(source.kind), '/messages', source.kind);
  }
  // The outcome of a report: what was reported may be hidden now, so it leads to the bell.
  if (source.kind === 'report_resolved' || source.kind === 'report_dismissed') {
    return message(t(source.kind), '/notifications', on(source.postId ?? source.commentId));
  }
  // Reactions to one post replace each other instead of piling up.
  if (PER_POST.includes(source.kind)) {
    return message(
      t(source.held ? `${source.kind}Held` : source.kind, { title, emoji: source.emoji ?? '' }),
      postUrl,
      on(source.postId),
    );
  }
  if (PER_COMMENT.includes(source.kind)) {
    return message(
      t(source.held ? `${source.kind}Held` : source.kind, { title }),
      commentUrl,
      on(source.commentId),
    );
  }
  return null;
}
