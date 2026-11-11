'use client';

import { Shield } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import type { FriendState } from '@features/friends/queries';

import { OPERATOR } from '@features/legal/operator';
import { CONTENT_RULES, type ContentRule } from '@features/moderation/schema';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath, postPath } from '@shared/lib/paths';
import { FriendButton } from '@features/friends/friend-button';
import { Avatar } from '@features/profiles/avatar';
import { TabIndicator } from '@shared/ui/view-transition';

import {
  type AppNotification,
  NOTIFICATION_TABS,
  type NotificationTab,
  isQuireNotice,
  isReportOutcome,
  isRestrictionKind,
} from './types';

const isRule = (value: string | null): value is ContentRule =>
  (CONTENT_RULES as readonly string[]).includes(value ?? '');

type Translate = ReturnType<typeof useTranslations<'Notifications'>>;

const GROUPED_KINDS = ['follow', 'repost', 'reaction', 'comment_like'] as const;
const isGroupedKind = (kind: string): kind is (typeof GROUPED_KINDS)[number] =>
  (GROUPED_KINDS as readonly string[]).includes(kind);

function describe(
  n: AppNotification,
  t: Translate,
  /** For report outcomes: "post", "comment" or "blog", in the reader's language. */
  target: string,
): { text: ReactNode; href: string } {
  const who = (chunks: ReactNode) => <b className="font-semibold">{chunks}</b>;
  const post = (chunks: ReactNode) => <span className="italic">{chunks}</span>;
  const values = {
    name: profileName(n.actor),
    title: n.post?.title || t('untitled'),
    // One person, several reactions: all of them, once each ("Anya reacted ❤️ 🔥 to …").
    emoji: n.actorCount === 1 && n.emojis.length > 1 ? n.emojis.join(' ') : (n.emoji ?? ''),
    who,
    post,
  };
  const postHref = n.post ? postPath(n.post.authorHandle, n.post.slug) : blogPath(n.actor.handle);
  const commentHref = n.commentId ? `${postHref}#c_${n.commentId}` : postHref;
  const text =
    n.second && n.actorCount > 1 && isGroupedKind(n.kind)
      ? t.rich(`grouped.${n.kind}`, {
          ...values,
          second: profileName(n.second),
          others: n.actorCount - 2,
        })
      : n.kind === 'friend_request' && n.invited
        ? t.rich('invitedRequest', values)
        : isReportOutcome(n.kind)
          ? t.rich(`kinds.${n.kind}`, { ...values, target })
          : n.heldSite !== null && (n.kind === 'post_pending' || n.kind === 'comment_pending')
            ? t.rich(`held.${n.kind}`, { ...values, site: n.heldSite || '?' })
            : t.rich(`kinds.${n.kind}`, values);

  switch (n.kind) {
    case 'report_resolved':
      // What was acted on is hidden now; the rules say what happens next.
      return { text, href: '/rules' };
    case 'report_dismissed':
      return { text, href: n.post ? postHref : '/rules' };
    case 'follow':
    case 'friend_request':
    case 'friend_accepted':
      return { text, href: blogPath(n.actor.handle) };
    case 'account_suspended':
    case 'account_restored':
      return { text, href: '/settings' };
    case 'message_removed':
    case 'message_restored':
      return { text, href: '/messages' };
    case 'comment':
    case 'reply':
    case 'mention':
    case 'comment_removed':
    case 'comment_pending':
    case 'comment_restored':
    case 'comment_like':
      return { text, href: commentHref };
    default:
      return { text, href: postHref };
  }
}

export function NotificationItem({
  notification,
  onNavigate,
}: {
  notification: AppNotification;
  onNavigate?: () => void;
}) {
  const t = useTranslations('Notifications');
  const tRules = useTranslations('Moderation.reasons');
  const tKinds = useTranslations('Moderation.kinds');
  const locale = useLocale();
  const timeZone = useTimeZone();
  const target = notification.target;
  const described = describe(
    notification,
    t,
    target === 'post' || target === 'comment' || target === 'profile' || target === 'message'
      ? tKinds(target)
      : '',
  );
  const href = described.href;
  // A request to answer, right here. Once answered the entry is gone from the database too:
  // declined, it goes from the list; accepted, it says so, with nothing left to press.
  const asked = notification.kind === 'friend_request';
  const [answered, setAnswered] = useState<FriendState | null>(null);
  if (asked && answered === 'none') return null;
  const nowFriends = asked && answered === 'friends';
  const text = nowFriends
    ? t.rich('nowFriends', {
        name: profileName(notification.actor),
        who: (chunks: ReactNode) => <b className="font-semibold">{chunks}</b>,
      })
    : described.text;
  // Accept and Decline under the line of a request. Nothing else in the bell has buttons: a
  // follow is just news.
  const choice =
    asked && !nowFriends ? (
      <FriendButton
        profileId={notification.actor.id}
        initial="received"
        name={profileName(notification.actor)}
        onChange={setAnswered}
      />
    ) : null;
  const entry = (
    <Link
      href={href}
      onClick={onNavigate}
      className={`flex gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-line/40 ${
        choice ? 'pb-12' : ''
      }`}
    >
      {isQuireNotice(notification.kind) ? (
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-line/70 text-muted"
        >
          <Shield size={18} />
        </span>
      ) : notification.second && notification.actorCount > 1 ? (
        // Two faces for a group: the newest in front.
        <span aria-hidden className="relative h-9 w-9 shrink-0">
          <span className="absolute bottom-0 right-0">
            <Avatar profile={notification.second} size={24} />
          </span>
          <span className="absolute left-0 top-0 rounded-full ring-2 ring-canvas">
            <Avatar profile={notification.actor} size={24} />
          </span>
        </span>
      ) : (
        <Avatar profile={notification.actor} size={36} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug">
          {text}
          {notification.kind === 'reaction' && notification.actorCount > 1 && (
            <span className="ml-1.5">{notification.emojis.join(' ')}</span>
          )}
        </span>
        {isRule(notification.rule) && (
          <span className="mt-1 block text-sm text-muted">
            {t('rule', { rule: tRules(notification.rule) })}
          </span>
        )}
        {notification.reason && (
          <span className="mt-1 block text-sm text-muted">
            {t('reason', { reason: notification.reason })}
          </span>
        )}
        {isRestrictionKind(notification.kind) && (
          <span className="mt-1 block text-sm text-muted">
            {t('appeal', { email: OPERATOR.contact })}
          </span>
        )}
        {notification.commentSnippet && (
          <span className="mt-1 line-clamp-2 block text-sm text-muted">
            “{notification.commentSnippet}”
          </span>
        )}
        <span className="mt-1 block text-xs text-muted">
          {formatPostDate(new Date(notification.createdAt), { locale, timeZone })}
        </span>
      </span>
      {notification.unread && (
        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-muted" aria-label={t('unread')} />
      )}
    </Link>
  );
  if (!choice) return entry;
  // The buttons sit over the bottom of the row, lined up with its text (a button can't go inside
  // the link).
  return (
    <div className="relative">
      {entry}
      <div className="absolute bottom-3 left-[60px] right-3">{choice}</div>
    </div>
  );
}

export function NotificationsEmpty({ tab = 'all' }: { tab?: NotificationTab }) {
  const t = useTranslations('Notifications');
  if (tab !== 'all') return <p className="px-6 py-10 text-center text-muted">{t('emptyTab')}</p>;
  return (
    <div className="px-6 py-10 text-center">
      <p className="text-lg font-semibold">{t('emptyTitle')}</p>
      <p className="mt-1 text-sm text-muted">{t('emptyText')}</p>
    </div>
  );
}

/** All · Comments · Reactions · Followers, at the top of the bell's panel. */
export function NotificationTabs({
  bar,
  current,
  onSelect,
}: {
  /** Names the sliding underline. */
  bar: string;
  current: NotificationTab;
  onSelect: (tab: NotificationTab) => void;
}) {
  const t = useTranslations('Notifications');
  return (
    <nav aria-label={t('tabs.label')} className="flex justify-center gap-5 text-sm">
      {NOTIFICATION_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => onSelect(tab)}
          aria-pressed={tab === current}
          className={`relative whitespace-nowrap pb-2.5 transition-colors ${
            tab === current ? 'font-medium text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          {t(`tabs.${tab}`)}
          {tab === current && <TabIndicator bar={bar} />}
        </button>
      ))}
    </nav>
  );
}
