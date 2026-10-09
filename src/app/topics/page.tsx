import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';

import { WhoToFollow } from '@features/feed/who-to-follow';
import { getFollowedIds, getSuggestedProfiles } from '@features/posts/queries';
import { getFollowedTopics, getTopics } from '@features/topics/queries';
import { FollowTopicButton } from '@features/topics/follow-topic-button';
import { getTopicName } from '@features/topics/topic-names';
import { sortTopics, topicPath } from '@features/topics/types';
import { getViewerId } from '@shared/lib/supabase/server';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Topics');
  return { title: t('title'), description: t('description') };
}

export default async function TopicsPage() {
  const [supabase, viewerId] = await Promise.all([createSupabaseServerClient(), getViewerId()]);
  const [allTopics, followed, t, topicName, suggestions, locale] = await Promise.all([
    getTopics(supabase),
    getFollowedTopics(supabase, viewerId),
    getTranslations('Topics'),
    getTopicName(),
    getSuggestedProfiles(supabase, 6, viewerId),
    getLocale(),
  ]);
  const topics = sortTopics(allTopics, topicName, locale);
  const followedIds = await getFollowedIds(
    supabase,
    viewerId,
    suggestions.map((s) => s.profile.id),
  );

  return (
    <main className="mx-auto grid max-w-[1120px] gap-14 px-4 pb-24 pt-12 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="mx-auto w-full max-w-[760px]">
        <h1 className="display-heading text-[40px]">{t('title')}</h1>
        <p className="mt-2 text-muted">{t('intro')}</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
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
      </div>
      {/* Where people come to look around, so this is where writers are suggested: beside the
          topics on wide screens, after them on narrow ones. */}
      <aside className="mx-auto w-full max-w-[760px] lg:sticky lg:top-[74px] lg:self-start">
        <WhoToFollow suggestions={suggestions} followedIds={followedIds} signedIn={!!viewerId} />
      </aside>
    </main>
  );
}
