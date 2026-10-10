import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { PagedPostList } from '@features/feed/paged-post-list';
import { TopicStrip } from '@features/topics/topic-strip';
import { getFollowedTopics, getTopics } from '@features/topics/queries';
import { WhoToFollow } from '@features/feed/who-to-follow';
import { loadFeedPage } from '@features/paging/actions';
import {
  getFeedPage,
  getFollowedIds,
  getLatestDrafts,
  getSuggestedProfiles,
} from '@features/posts/queries';
import { ContinueWriting } from '@features/editor/continue-writing';
import type { FeedTab } from '@features/posts/types';
import { ReadLaterStrip } from '@features/saved/read-later-strip';
import { getLongestWaiting } from '@features/saved/queries';
import { AppMenu } from '@features/shell/app-menu';
import { TabContent, TabIndicator } from '@shared/ui/view-transition';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';
import { getViewer } from '@features/profiles/viewer';

type Props = { searchParams: Promise<{ tab?: string }> };

export default async function HomePage({ searchParams }: Props) {
  const { tab: tabParam } = await searchParams;
  const [supabase, viewer, t] = await Promise.all([
    createSupabaseServerClient(),
    getViewer(),
    getTranslations('Home'),
  ]);
  const viewerId = viewer?.id ?? null;
  // Following, then the reader's topics, then what's trending. Signed out there is nothing
  // to follow, so Trending leads (the other tabs ask to sign in).
  const tabs: Array<[FeedTab, string]> = viewer
    ? [
        ['following', t('following')],
        ['topics', t('topics')],
        ['trending', t('trending')],
      ]
    : [
        ['trending', t('trending')],
        ['following', t('following')],
        ['topics', t('topics')],
      ];
  const tab: FeedTab = tabs.find(([value]) => value === tabParam)?.[0] ?? tabs[0]![0];
  const [page, topics, followedTopics, waiting, drafts] = await Promise.all([
    getFeedPage(supabase, tab, viewerId),
    getTopics(supabase),
    getFollowedTopics(supabase, viewerId),
    viewer ? getLongestWaiting(supabase) : Promise.resolve([]),
    viewer ? getLatestDrafts(supabase, viewer.id) : Promise.resolve([]),
  ]);
  // Home is the reader's own feed. People to follow show signed out (beside the feed), and
  // signed in only when the Following feed is empty, as a way to start it.
  const emptyFollowing = !!viewer && tab === 'following' && page.items.length === 0;
  const suggestions =
    !viewer || emptyFollowing ? await getSuggestedProfiles(supabase, 5, viewerId) : [];
  const followedIds = await getFollowedIds(
    supabase,
    viewerId,
    suggestions.map((s) => s.profile.id),
  );

  const tabClass = (active: boolean) =>
    `relative py-3 ${active ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  const feed = (
    <main className="min-h-[calc(100vh-50px)] border-line min-[721px]:border-x">
      <nav
        className="flex justify-center gap-6 border-b border-line px-6 text-[15px]"
        aria-label={t('feed')}
      >
        {tabs.map(([value, label]) => (
          <Link
            key={value}
            href={`/?tab=${value}`}
            className={tabClass(tab === value)}
            aria-current={tab === value ? 'page' : undefined}
          >
            {label}
            {tab === value && <TabIndicator bar="feed" />}
          </Link>
        ))}
      </nav>
      <TabContent tab={tab}>
        {tab === 'topics' && viewer && followedTopics.size === 0 && (
          <p className="border-b border-line px-6 py-4 text-sm text-muted">
            {t.rich('pickTopics', {
              topics: (chunks) => (
                <Link href="/explore#topics" className="text-accent hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
        <PagedPostList
          key={tab}
          initial={page.items}
          initialCursor={page.nextCursor}
          loadMore={loadFeedPage.bind(null, tab)}
          empty={
            tab === 'following'
              ? viewer
                ? t('emptyFollowing')
                : t('emptyFollowingSignedOut')
              : tab === 'topics'
                ? viewer
                  ? followedTopics.size === 0
                    ? ''
                    : t('emptyTopics')
                  : t('emptyTopicsSignedOut')
                : t('emptyTrending')
          }
        />
        {emptyFollowing && (
          <div className="px-6 pb-8">
            <WhoToFollow suggestions={suggestions} followedIds={followedIds} signedIn />
          </div>
        )}
      </TabContent>
    </main>
  );
  // Beside the feed: signed in, what's waited longest on Read later and the drafts the reader left
  // off; signed out, writers to start with (topics are in the left column).
  const aside = (
    <div className="sticky top-[50px] hidden max-w-[340px] self-start px-6 py-6 min-[1025px]:block">
      {!viewer && (
        <WhoToFollow suggestions={suggestions} followedIds={followedIds} signedIn={false} />
      )}
      {viewer && <ReadLaterStrip posts={waiting} />}
      {viewer && <ContinueWriting drafts={drafts} />}
    </div>
  );

  // The feed in the middle, two equal columns either side (the menu on the left when signed in),
  // so it's centered at every width. Below 1025px it's the feed alone.
  return (
    <div className="mx-auto grid max-w-[1440px] justify-center min-[721px]:grid-cols-[minmax(0,600px)] min-[1025px]:grid-cols-[minmax(0,1fr)_600px_minmax(0,1fr)]">
      <aside className="sticky top-[50px] hidden h-[calc(100vh-50px)] justify-end min-[1025px]:flex">
        {/* Signed in, the menu; signed out, where it would be, the way into topics. */}
        <div className="w-full max-w-[220px]">
          {viewer ? (
            <AppMenu profile={viewer} />
          ) : (
            <div className="py-8 pr-6">
              <TopicStrip topics={topics} />
            </div>
          )}
        </div>
      </aside>
      {feed}
      {aside}
    </div>
  );
}
