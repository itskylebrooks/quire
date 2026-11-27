import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTimeZone, getTranslations } from 'next-intl/server';

import { BlockedSites } from '@features/moderation/blocked-sites';
import {
  getBlockedSites,
  getHidden,
  getLog,
  getQueue,
  getRanking,
  getSuspensions,
} from '@features/moderation/queue';
import { RankButton } from '@features/moderation/rank-button';
import { RestoreButton } from '@features/moderation/restore-button';
import { QueueItemCard } from '@features/moderation/queue-item';
import { isModerator } from '@features/moderation/roles';
import { CONTENT_RULES, type ContentRule } from '@features/moderation/schema';
import { UnsuspendButton } from '@features/moderation/unsuspend-button';
import { profileName } from '@features/profiles/types';
import { features } from '@shared/lib/features-server';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath } from '@shared/lib/paths';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('ModerationPage');
  return { title: t('title'), robots: { index: false } };
}

type Props = { searchParams: Promise<{ tab?: string }> };

const TABS = ['queue', 'hidden', 'suspended', 'ranking', 'sites', 'log'] as const;
type Tab = (typeof TABS)[number];

const ACTIONS = [
  'hide_post',
  'restore_post',
  'remove_comment',
  'restore_comment',
  'remove_message',
  'restore_message',
  'suspend',
  'unsuspend',
  'dismiss',
  'auto_hide',
  'unrank',
  'rerank',
] as const;
const isAction = (action: string): action is (typeof ACTIONS)[number] =>
  (ACTIONS as readonly string[]).includes(action);
const isRule = (rule: string): rule is ContentRule =>
  (CONTENT_RULES as readonly string[]).includes(rule);

export default async function ModerationPage({ searchParams }: Props) {
  // Not a moderator: the page doesn't exist for you.
  if (!(await isModerator())) notFound();
  const { tab: tabParam } = await searchParams;
  // Ranking is about Trending and Topics: no tab while both are hidden.
  const on = await features();
  const tabs: Tab[] = TABS.filter((value) => value !== 'ranking' || on.trending || on.topics);
  const tab = tabs.find((value) => value === tabParam) ?? 'queue';
  const timeZone = await getTimeZone();
  const [t, tRules, locale, format] = await Promise.all([
    getTranslations('ModerationPage'),
    getTranslations('Moderation.reasons'),
    getLocale(),
    getFormatter(),
  ]);
  const supabase = await createSupabaseServerClient();
  // Reported content may already be hidden from readers; the service role lets moderators see
  // it. Without the key, previews show only what the moderator could see anyway.
  const content = getAdminClient() ?? supabase;

  const [queue, hidden, suspensions, log, ranking, sites] = await Promise.all([
    tab === 'queue' ? getQueue(supabase, content) : [],
    tab === 'hidden' ? getHidden(content) : [],
    tab === 'suspended' ? getSuspensions(supabase) : [],
    tab === 'log' ? getLog(supabase) : [],
    tab === 'ranking' ? getRanking(supabase) : [],
    tab === 'sites' ? getBlockedSites(supabase) : [],
  ]);

  return (
    <main className="mx-auto max-w-column px-4 pb-24 pt-12">
      <h1 className="display-heading text-[40px]">{t('title')}</h1>
      <nav
        className="-mx-4 mt-4 flex gap-6 overflow-x-auto whitespace-nowrap border-b border-line px-4 pb-3 text-[15px]"
        aria-label={t('title')}
      >
        {tabs.map((value) => (
          <Link
            key={value}
            href={value === 'queue' ? '/moderation' : `/moderation?tab=${value}`}
            aria-current={tab === value ? 'page' : undefined}
            className={tab === value ? 'font-medium' : 'text-muted hover:text-ink'}
          >
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>

      {tab === 'queue' &&
        (queue.length === 0 ? (
          <p className="py-12 text-center text-muted">{t('emptyQueue')}</p>
        ) : (
          <ul className="mt-6 space-y-4">
            {queue.map((item) => (
              <QueueItemCard key={`${item.targetType}:${item.targetId}`} item={item} />
            ))}
          </ul>
        ))}

      {tab === 'hidden' &&
        (hidden.length === 0 ? (
          <p className="py-12 text-center text-muted">{t('emptyHidden')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {hidden.map((entry) => (
              <li key={`${entry.kind}:${entry.id}`} className="flex items-start gap-3 py-4">
                <Link href={entry.href} className="min-w-0 flex-1">
                  <span className="block text-xs uppercase tracking-wide text-muted">
                    {t(`kinds.${entry.kind}`)} ·{' '}
                    {entry.state === 'pending'
                      ? t('waitingForModerator')
                      : t('removedByModerators')}
                  </span>
                  <span className="mt-0.5 block font-semibold">
                    {entry.kind === 'post'
                      ? entry.title || t('untitled')
                      : entry.body || t('noText')}
                  </span>
                  <span className="block text-sm text-muted">
                    {entry.author ? `@${entry.author.handle}` : t('deletedAccount')}
                    {entry.kind === 'post' && entry.reason && <> · “{entry.reason}”</>}
                  </span>
                </Link>
                <RestoreButton kind={entry.kind} id={entry.id} />
              </li>
            ))}
          </ul>
        ))}

      {tab === 'suspended' &&
        (suspensions.length === 0 ? (
          <p className="py-12 text-center text-muted">{t('emptySuspended')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {suspensions.map((entry) => (
              <li key={entry.profile.id} className="flex items-center gap-3 py-4">
                <Link href={blogPath(entry.profile.handle)} className="min-w-0 flex-1">
                  <span className="block font-semibold">{profileName(entry.profile)}</span>
                  <span className="block text-sm text-muted">
                    @{entry.profile.handle} ·{' '}
                    {entry.until
                      ? t('until', {
                          date: format.dateTime(new Date(entry.until), { dateStyle: 'medium' }),
                        })
                      : t('untilLifted')}
                    {isRule(entry.rule) && <> · {tRules(entry.rule)}</>}
                    {entry.reason && <> · {entry.reason}</>}
                  </span>
                </Link>
                <UnsuspendButton profileId={entry.profile.id} handle={entry.profile.handle} />
              </li>
            ))}
          </ul>
        ))}

      {/* How Trending sees the last 30 days: each score in its parts, so the formula can be watched
          on real posts and a ring of accounts stands out; and the posts taken out of the ranked
          feeds, kept at the end. */}
      {tab === 'ranking' &&
        (ranking.length === 0 ? (
          <p className="py-12 text-center text-muted">{t('ranking.empty')}</p>
        ) : (
          <div className="-mx-4 mt-4 overflow-x-auto px-4">
            <p className="mb-3 text-sm text-muted">{t('ranking.intro')}</p>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="py-2 pr-3 font-medium">{t('ranking.post')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.views')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.reads')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.reactions')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.comments')}</th>
                  <th className="py-2 pr-3 text-right font-medium">
                    {t('ranking.recommendations')}
                  </th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.age')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('ranking.score')}</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ranking.map((row) => (
                  <tr key={row.postId} className={row.ranked ? '' : 'text-muted'}>
                    <td className="max-w-[260px] py-2 pr-3">
                      <Link href={row.href} className="block truncate font-medium">
                        {row.title || t('untitled')}
                      </Link>
                      {!row.ranked && (
                        <span className="text-xs text-muted">{t('ranking.out')}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.views}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.reads}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.reactors}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.commenters}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.recommenders}</td>
                    <td
                      className="py-2 pr-3 text-right tabular-nums"
                      title={t('ranking.slowness', { factor: row.slowness.toFixed(1) })}
                    >
                      {t('ranking.hours', { count: Math.round(row.ageHours) })}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.score.toFixed(3)}</td>
                    <td className="py-2 text-right">
                      <RankButton postId={row.postId} ranked={row.ranked} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'sites' && <BlockedSites sites={sites} />}

      {tab === 'log' &&
        (log.length === 0 ? (
          <p className="py-12 text-center text-muted">{t('emptyLog')}</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-sm">
            {log.map((entry) => (
              <li key={entry.id} className="py-3">
                <span className="font-semibold">
                  {entry.moderator
                    ? `@${entry.moderator.handle}`
                    : entry.moderatorHandle
                      ? t('moderatorDeleted', { handle: entry.moderatorHandle })
                      : 'Quire'}
                </span>{' '}
                {isAction(entry.action) ? t(`actions.${entry.action}`) : entry.action}{' '}
                <span className="text-muted">
                  (
                  {['post', 'comment', 'profile'].includes(entry.targetType)
                    ? t(`kinds.${entry.targetType as 'post' | 'comment' | 'profile'}`)
                    : entry.targetType}{' '}
                  {entry.targetId.slice(0, 8)})
                </span>
                {isRule(entry.rule) && <span className="text-muted"> · {tRules(entry.rule)}</span>}
                {entry.reason && <span className="text-muted"> · “{entry.reason}”</span>}
                <span className="block text-xs text-muted" suppressHydrationWarning>
                  {formatPostDate(new Date(entry.createdAt), { locale, timeZone })}
                </span>
              </li>
            ))}
          </ul>
        ))}
    </main>
  );
}
