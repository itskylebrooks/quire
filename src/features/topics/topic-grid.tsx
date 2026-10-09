import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { FollowTopicButton } from './follow-topic-button';
import { getFollowedTopics, getTopics } from './queries';
import { getTopicName } from './topic-names';
import { sortTopics, topicPath } from './types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Every topic in alphabetical order (in the reader's language), each with Follow. */
export async function TopicGrid({
  supabase,
  viewerId,
}: {
  supabase: ServerSupabase;
  viewerId: string | null;
}) {
  const [allTopics, followed, t, topicName, locale] = await Promise.all([
    getTopics(supabase),
    getFollowedTopics(supabase, viewerId),
    getTranslations('Topics'),
    getTopicName(),
    getLocale(),
  ]);
  const topics = sortTopics(allTopics, topicName, locale);
  return (
    <section id="topics">
      <h2 className="text-lg font-bold">{t('title')}</h2>
      <p className="mt-1 text-sm text-muted">{t('intro')}</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {topics.map((topic) => (
          <li
            key={topic.slug}
            className="flex items-center gap-3 rounded-xl border border-line px-4 py-3"
          >
            <Link href={topicPath(topic.slug)} className="min-w-0 flex-1">
              <span className="block font-semibold">{topicName(topic)}</span>
              <span className="block text-[13px] text-muted">
                {t('counts', { posts: topic.posts, followers: topic.followers })}
              </span>
            </Link>
            <FollowTopicButton
              slug={topic.slug}
              initiallyFollowing={followed.has(topic.slug)}
              signedIn={!!viewerId}
              size="sm"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
