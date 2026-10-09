import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { TopicWithStats } from './queries';
import { topicPath, useTopicName } from './types';

/** Topics to explore, beside the feed: followed ones first, then the busiest. */
export function TopicStrip({
  topics,
  followed,
}: {
  topics: TopicWithStats[];
  followed: Set<string>;
}) {
  const t = useTranslations('Topics');
  const topicName = useTopicName();
  if (topics.length === 0) return null;
  const shown = [...topics]
    .sort(
      (a, b) => Number(followed.has(b.slug)) - Number(followed.has(a.slug)) || b.posts - a.posts,
    )
    .slice(0, 12);
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">{t('title')}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {shown.map((topic) => (
          <li key={topic.slug}>
            <Link
              href={topicPath(topic.slug)}
              className={`block rounded-full border px-3 py-1 text-sm transition-colors ${
                followed.has(topic.slug)
                  ? 'border-accent/60 text-accent'
                  : 'border-line text-muted hover:text-ink'
              }`}
            >
              {topicName(topic)}
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href="/topics"
        className="mt-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        {t('all')} <ArrowRight size={14} aria-hidden />
      </Link>
    </section>
  );
}
