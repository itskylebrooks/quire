import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getFormatter, getLocale, getTimeZone, getTranslations } from 'next-intl/server';

import type { ViewSource } from '@features/article/view-source';
import { getViewer } from '@features/profiles/viewer';
import { DailyChart } from '@features/stats/daily-chart';
import { STAT_PERIODS, type StatPeriod, getWriterStats } from '@features/stats/queries';

const SOURCES: ViewSource[] = ['quire', 'direct', 'email', 'search', 'social', 'link'];
import { requireFeature } from '@shared/lib/features-server';
import { formatPostDate } from '@shared/lib/format-date';
import { postPath } from '@shared/lib/paths';
import { TabContent, TabIndicator } from '@shared/ui/view-transition';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Stats');
  return { title: t('title'), robots: { index: false } };
}

type Props = { searchParams: Promise<{ days?: string }> };

/** Stats for writers: how their posts are read and answered, over a period they pick. */
export default async function StatsPage({ searchParams }: Props) {
  await requireFeature('stats');
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/stats');
  const requested = Number((await searchParams).days);
  const days: StatPeriod = STAT_PERIODS.find((period) => period === requested) ?? 30;
  const timeZone = await getTimeZone();
  const [stats, t, format, locale] = await Promise.all([
    getWriterStats(await createSupabaseServerClient(), days, timeZone),
    getTranslations('Stats'),
    getFormatter(),
    getLocale(),
  ]);

  const change = (now: number, before: number) =>
    before === 0
      ? now > 0
        ? t('newThisPeriod')
        : null
      : t('change', {
          change: format.number((now - before) / before, {
            style: 'percent',
            signDisplay: 'exceptZero',
            maximumFractionDigits: 0,
          }),
        });

  const cards = stats
    ? [
        { label: t('views'), value: stats.views, note: change(stats.views, stats.viewsBefore) },
        {
          label: t('followers'),
          value: stats.followers,
          note: t('newFollowers', { count: stats.newFollowers }),
        },
        { label: t('reactions'), value: stats.reactions, note: null },
        { label: t('comments'), value: stats.comments, note: null },
        { label: t('recommendations'), value: stats.recommendations, note: null },
      ]
    : [];
  const number = (value: number) => format.number(value);

  return (
    <main className="mx-auto max-w-wide px-4 pb-24 pt-12">
      <h1 className="display-heading text-[40px]">{t('title')}</h1>
      <p className="mt-2 text-muted">{t('intro')}</p>
      <nav className="mt-6 flex gap-5 border-b border-line text-[15px]" aria-label={t('period')}>
        {STAT_PERIODS.map((period) => (
          <Link
            key={period}
            href={period === 30 ? '/stats' : `/stats?days=${period}`}
            aria-current={period === days ? 'page' : undefined}
            className={`relative pb-3 ${period === days ? 'font-medium' : 'text-muted hover:text-ink'}`}
          >
            {period === 365 ? t('year') : t('days', { count: period })}
            {period === days && <TabIndicator bar="stats" />}
          </Link>
        ))}
      </nav>

      <TabContent tab={String(days)}>
        {!stats ? (
          <p className="py-12 text-center text-muted">{t('unavailable')}</p>
        ) : (
          <>
            <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {cards.map((card) => (
                <div key={card.label} className="rounded-xl border border-line px-4 py-3">
                  <dt className="text-xs text-muted">{card.label}</dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums">{number(card.value)}</dd>
                  {card.note && <dd className="mt-0.5 text-xs text-muted">{card.note}</dd>}
                </div>
              ))}
            </dl>

            <section className="mt-10" aria-labelledby="views-title">
              <h2 id="views-title" className="mb-3 text-lg font-bold">
                {t('viewsPerDay')}
              </h2>
              <DailyChart daily={stats.daily} />
            </section>

            <section className="mt-10" aria-labelledby="sources-title">
              <h2 id="sources-title" className="mb-3 text-lg font-bold">
                {t('sources')}
              </h2>
              {stats.views === 0 ? (
                <p className="text-sm text-muted">{t('peak', { count: 0 })}</p>
              ) : (
                <ul className="space-y-2">
                  {SOURCES.map((source) => {
                    const count = stats.sources[source] ?? 0;
                    if (count === 0) return null;
                    const share = count / stats.views;
                    return (
                      <li key={source} className="flex items-center gap-3 text-sm">
                        <span className="w-32 shrink-0">{t(`source.${source}`)}</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                          <span
                            className="block h-full rounded-full bg-accent-fill"
                            style={{ width: `${Math.max(1, Math.round(share * 100))}%` }}
                          />
                        </span>
                        <span className="w-20 shrink-0 text-right tabular-nums text-muted">
                          {format.number(share, { style: 'percent', maximumFractionDigits: 0 })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="mt-10" aria-labelledby="posts-title">
              <h2 id="posts-title" className="mb-3 text-lg font-bold">
                {t('posts')}
              </h2>
              {stats.posts.length === 0 ? (
                <p className="py-8 text-center text-muted">{t('noPosts')}</p>
              ) : (
                <div className="-mx-4 overflow-x-auto px-4">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-muted">
                        <th className="py-2 pr-3 font-medium">{t('post')}</th>
                        <th className="px-2 py-2 text-right font-medium">{t('viewsInPeriod')}</th>
                        <th className="px-2 py-2 text-right font-medium">{t('allTime')}</th>
                        <th className="px-2 py-2 text-right font-medium">{t('reactions')}</th>
                        <th className="px-2 py-2 text-right font-medium">{t('comments')}</th>
                        <th className="py-2 pl-2 text-right font-medium">{t('recommendations')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.posts.map((post) => (
                        <tr key={post.id}>
                          <td className="max-w-[280px] py-2.5 pr-3">
                            <Link
                              href={postPath(viewer.handle, post.slug)}
                              className="block truncate font-medium hover:underline"
                            >
                              {post.title || t('untitled')}
                            </Link>
                            {post.liveAt && (
                              <span className="text-xs text-muted">
                                {formatPostDate(new Date(post.liveAt), { locale, timeZone })}
                              </span>
                            )}
                          </td>
                          <td className="px-2 text-right tabular-nums">{number(post.views)}</td>
                          <td className="px-2 text-right tabular-nums text-muted">
                            {number(post.totalViews)}
                          </td>
                          <td className="px-2 text-right tabular-nums">{number(post.reactions)}</td>
                          <td className="px-2 text-right tabular-nums">{number(post.comments)}</td>
                          <td className="pl-2 text-right tabular-nums">
                            {number(post.recommendations)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <p className="mt-8 text-xs text-muted">{t('footnote')}</p>
          </>
        )}
      </TabContent>
    </main>
  );
}
