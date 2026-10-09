import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { PagedPostList } from '@features/feed/paged-post-list';
import { TopicStrip } from '@features/topics/topic-strip';
import { getFollowedTopics, getTopics } from '@features/topics/queries';
import { WhoToFollow } from '@features/feed/who-to-follow';
import { loadFeedPage } from '@features/paging/actions';
import { getFeedPage, getFollowedIds, getSuggestedProfiles } from '@features/posts/queries';
import type { FeedTab } from '@features/posts/types';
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
  const [page, topics, followedTopics] = await Promise.all([
    getFeedPage(supabase, tab, viewerId),
    getTopics(supabase),
    getFollowedTopics(supabase, viewerId),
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
    `relative py-5 ${active ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  const feed = (
    <main className="min-h-[calc(100vh-50px)] border-line min-[721px]:border-x">
      <nav className="flex gap-6 border-b border-line px-6 text-[15px]" aria-label={t('feed')}>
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
                <Link href="/topics" className="text-accent hover:underline">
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
  const aside = (
    <div className="sticky top-[50px] hidden self-start px-6 py-6 min-[721px]:block">
      {!viewer && (
        <WhoToFollow suggestions={suggestions} followedIds={followedIds} signedIn={false} />
      )}
      <TopicStrip topics={topics} followed={followedTopics} />
    </div>
  );

  if (!viewer) {
    return (
      <div className="mx-auto grid max-w-[1020px] min-[721px]:grid-cols-[minmax(0,600px)_minmax(0,420px)]">
        {feed}
        {aside}
      </div>
    );
  }

  // Signed in: menu, feed and suggestions. The menu narrows below 1240px and hides below 1024px.
  return (
    <div className="mx-auto grid max-w-[1440px] justify-center min-[721px]:grid-cols-[minmax(0,600px)_minmax(0,420px)] min-[1025px]:grid-cols-[220px_minmax(0,600px)_minmax(0,420px)] min-[1241px]:grid-cols-[minmax(0,420px)_600px_minmax(0,420px)]">
      <aside className="sticky top-[50px] hidden h-[calc(100vh-50px)] justify-end min-[1025px]:flex">
        <div className="w-[220px]">
          <AppMenu profile={viewer} />
        </div>
      </aside>
      {feed}
      {aside}
    </div>
  );
}
