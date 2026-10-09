import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTimeZone, getTranslations } from 'next-intl/server';

import { getHidden, getLog, getQueue, getSuspensions } from '@features/moderation/queue';
import { RestoreButton } from '@features/moderation/restore-button';
import { QueueItemCard } from '@features/moderation/queue-item';
import { isModerator } from '@features/moderation/roles';
import { UnsuspendButton } from '@features/moderation/unsuspend-button';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath } from '@shared/lib/paths';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('ModerationPage');
  return { title: t('title'), robots: { index: false } };
}

type Props = { searchParams: Promise<{ tab?: string }> };

const TABS = ['queue', 'hidden', 'suspended', 'log'] as const;

const ACTIONS = [
  'hide_post',
  'restore_post',
  'remove_comment',
  'restore_comment',
  'suspend',
  'unsuspend',
  'dismiss',
  'auto_hide',
] as const;
const isAction = (action: string): action is (typeof ACTIONS)[number] =>
  (ACTIONS as readonly string[]).includes(action);

export default async function ModerationPage({ searchParams }: Props) {
  // Not a moderator: the page doesn't exist for you.
  if (!(await isModerator())) notFound();
  const { tab: tabParam } = await searchParams;
  const tab = TABS.find((value) => value === tabParam) ?? 'queue';
  const timeZone = await getTimeZone();
  const [t, locale, format] = await Promise.all([
    getTranslations('ModerationPage'),
    getLocale(),
    getFormatter(),
  ]);
  const supabase = await createSupabaseServerClient();
  // Reported content may already be hidden from readers; the service role lets moderators see
  // it. Without the key, previews show only what the moderator could see anyway.
  const content = getAdminClient() ?? supabase;

  const [queue, hidden, suspensions, log] = await Promise.all([
    tab === 'queue' ? getQueue(supabase, content) : [],
    tab === 'hidden' ? getHidden(content) : [],
    tab === 'suspended' ? getSuspensions(supabase) : [],
    tab === 'log' ? getLog(supabase) : [],
  ]);

  return (
    <main className="mx-auto max-w-[720px] px-4 pb-24 pt-12">
      <h1 className="display-heading text-[40px]">{t('title')}</h1>
      <nav
        className="-mx-4 mt-4 flex gap-6 overflow-x-auto whitespace-nowrap border-b border-line px-4 pb-3 text-[15px]"
        aria-label={t('title')}
      >
        {TABS.map((value) => (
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
                    {entry.state === 'pending' ? t('hiddenAfterReports') : t('removedByModerators')}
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
                    {entry.reason && <> · {entry.reason}</>}
                  </span>
                </Link>
                <UnsuspendButton profileId={entry.profile.id} handle={entry.profile.handle} />
              </li>
            ))}
          </ul>
        ))}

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
