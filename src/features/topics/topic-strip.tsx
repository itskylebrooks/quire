import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';

import type { TopicWithStats } from './queries';
import { sortTopics, topicPath, useTopicName } from './types';

/**
 * Topics beside the feed. Signed in, only the ones the reader follows ("Your topics"): home shows
 * what they chose, not more to choose from. Signed out, the busiest twelve and a way to all of
 * them. Always in alphabetical order.
 */
export function TopicStrip({
  topics,
  followed,
  signedIn,
}: {
  topics: TopicWithStats[];
  followed: Set<string>;
  signedIn: boolean;
}) {
  const t = useTranslations('Topics');
  const topicName = useTopicName();
  const locale = useLocale();
  const shown = sortTopics(
    signedIn
      ? topics.filter((topic) => followed.has(topic.slug))
      : [...topics].sort((a, b) => b.posts - a.posts).slice(0, 12),
    topicName,
    locale,
  );
  if (shown.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">{signedIn ? t('yours') : t('title')}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {shown.map((topic) => (
          <li key={topic.slug}>
            <Link
              href={topicPath(topic.slug)}
              className="block rounded-full border border-line px-3 py-1 text-sm text-muted transition-colors hover:text-ink"
            >
              {topicName(topic)}
            </Link>
          </li>
        ))}
      </ul>
      {!signedIn && (
        <Link
          href="/explore#topics"
          className="mt-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
        >
          {t('all')} <ArrowRight size={14} aria-hidden />
        </Link>
      )}
    </section>
  );
}
