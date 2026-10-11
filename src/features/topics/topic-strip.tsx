import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import type { TopicWithStats } from './queries';
import { sortTopics, topicPath, useTopicName } from './types';

/**
 * Topics in the left column for someone signed out (where the menu is once signed in): the
 * busiest eight as a list, each with how many posts it had this week, and a way to all of them.
 * In alphabetical order. (Signed in, home shows only what the reader chose.)
 */
export function TopicStrip({
  topics,
  explore,
}: {
  topics: TopicWithStats[];
  /** Whether Explore, where every topic is, is on. */
  explore: boolean;
}) {
  const t = useTranslations('Topics');
  const topicName = useTopicName();
  const locale = useLocale();
  const shown = sortTopics(
    [...topics].sort((a, b) => b.posts - a.posts).slice(0, 8),
    topicName,
    locale,
  );
  if (shown.length === 0) return null;
  return (
    <nav aria-label={t('title')}>
      <h2 className="px-2 text-lg font-bold">{t('title')}</h2>
      <ul className="mt-2 space-y-0.5">
        {shown.map((topic) => (
          <li key={topic.slug}>
            <Link
              href={topicPath(topic.slug)}
              title={t('thisWeek', { count: topic.postsThisWeek })}
              className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-line/50"
            >
              <span className="min-w-0 truncate text-[15px]">{topicName(topic)}</span>
              {topic.postsThisWeek > 0 && (
                <span className="shrink-0 text-[13px] text-muted">
                  {t('newCount', { count: topic.postsThisWeek })}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {explore && (
        <Link
          href="/explore#topics"
          className="mt-3 inline-flex items-center gap-1 px-2 text-sm text-muted hover:text-ink"
        >
          {t('all')} <ArrowRight size={14} aria-hidden />
        </Link>
      )}
    </nav>
  );
}
