import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { PagedPostList } from '@features/feed/paged-post-list';
import { loadTopicPage } from '@features/paging/actions';
import { type TopicSort, getTopicPage } from '@features/topics/feed';
import { FollowTopicButton } from '@features/topics/follow-topic-button';
import { getFollowedTopics, getTopic } from '@features/topics/queries';
import { getTopicName } from '@features/topics/topic-names';
import { topicPath } from '@features/topics/types';
import { feature, requireFeature } from '@shared/lib/features-server';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sort?: string }>;
};

/** The topic, once per request: the page and its metadata both ask for it. */
const loadTopic = cache(async (slug: string) => getTopic(await createSupabaseServerClient(), slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const topic = await loadTopic(slug);
  if (!topic) return {};
  const [t, topicName] = await Promise.all([getTranslations('Topics'), getTopicName()]);
  return {
    title: topicName(topic),
    description: t('topicDescription', { topic: topicName(topic) }),
  };
}

export default async function TopicPage({ params, searchParams }: Props) {
  await requireFeature('topics');
  const [{ slug }, { sort: sortParam }] = await Promise.all([params, searchParams]);
  const sort: TopicSort = sortParam === 'latest' ? 'latest' : 'top';
  const [supabase, viewerId] = await Promise.all([createSupabaseServerClient(), getViewerId()]);
  const topic = await loadTopic(slug);
  if (!topic) notFound();
  const [page, followed, t, topicName, explore] = await Promise.all([
    getTopicPage(supabase, topic.slug, sort),
    getFollowedTopics(supabase, viewerId),
    getTranslations('Topics'),
    getTopicName(),
    feature('explore'),
  ]);

  const tabClass = (active: boolean) =>
    active ? 'font-medium text-ink' : 'text-muted hover:text-ink';
  return (
    <main className="mx-auto min-h-[calc(100vh-50px)] max-w-feed border-line pb-16 min-[721px]:border-x">
      <div className="px-6 pb-2 pt-12">
        {/* Every topic is listed on Explore. */}
        {explore && (
          <Link
            href="/explore#topics"
            className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
          >
            <ArrowLeft size={14} aria-hidden /> {t('all')}
          </Link>
        )}
        <div className="mt-2 flex items-center gap-4">
          <h1 className="display-heading min-w-0 flex-1 text-[36px] leading-tight">
            {topicName(topic)}
          </h1>
          <FollowTopicButton
            slug={topic.slug}
            initiallyFollowing={followed.has(topic.slug)}
            signedIn={!!viewerId}
          />
        </div>
        <p className="mt-1 text-sm text-muted">
          {t('counts', { posts: topic.posts, followers: topic.followers })}
        </p>
      </div>
      <nav className="flex gap-6 border-b border-line px-6 py-4 text-[15px]" aria-label={t('sort')}>
        {(
          [
            ['top', t('top')],
            ['latest', t('latest')],
          ] as const
        ).map(([value, label]) => (
          <Link
            key={value}
            href={`${topicPath(topic.slug)}${value === 'top' ? '' : '?sort=latest'}`}
            className={tabClass(sort === value)}
            aria-current={sort === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <PagedPostList
        key={sort}
        initial={page.items}
        initialCursor={page.nextCursor}
        loadMore={loadTopicPage.bind(null, topic.slug, sort)}
        empty={sort === 'top' ? t('emptyTop') : t('emptyLatest')}
      />
    </main>
  );
}
