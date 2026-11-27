import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { WhoToFollow } from '@features/feed/who-to-follow';
import { TopicGrid } from '@features/topics/topic-grid';
import { getFollowedIds, getSuggestedProfiles } from '@features/social/queries';
import { ExploreField } from '@features/search/explore-field';
import { MAX_QUERY_LENGTH, explorePath } from '@features/search/query';
import { BlogResults, PostResults } from '@features/search/results';
import { feature, requireFeature } from '@shared/lib/features-server';
import { withinRateLimit } from '@shared/lib/rate-limit';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

type Props = { searchParams: Promise<{ q?: string | string[]; tab?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getTranslations('Search');
  // The page itself is worth finding; a page of search results isn't.
  const searching = !!first((await searchParams).q)?.trim();
  return {
    title: t('title'),
    description: t('description'),
    ...(searching ? { robots: { index: false } } : {}),
  };
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Explore, where reading goes beyond what you chose: search at the top (posts by their words,
 * blogs by name), and until something is typed, writers you might like and every topic.
 */
export default async function ExplorePage({ searchParams }: Props) {
  await requireFeature('explore');
  const params = await searchParams;
  const q = (first(params.q) ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  const tab = first(params.tab) === 'blogs' ? 'blogs' : 'posts';
  const [supabase, viewerId, t, tHome] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('Search'),
    getTranslations('Home'),
  ]);

  return (
    <main className="mx-auto min-h-[calc(100vh-50px)] max-w-feed border-line pb-24 min-[721px]:border-x">
      <div className="px-6 pt-12">
        <h1 className="display-heading mb-5 text-[40px]">{t('title')}</h1>
        <ExploreField key={tab} initial={q} tab={tab} />
      </div>
      {q ? (
        // Results come while typing, so the same limit as before keeps one client from flooding.
        (await withinRateLimit('search', 60, 60_000)) ? (
          <>
            <nav
              className="mt-6 flex gap-6 border-b border-line px-6 pb-3 text-[15px]"
              aria-label={t('results')}
            >
              {(['posts', 'blogs'] as const).map((name) => (
                <Link
                  key={name}
                  href={explorePath(q, name)}
                  replace
                  scroll={false}
                  aria-current={tab === name ? 'page' : undefined}
                  className={tab === name ? 'font-medium' : 'text-muted hover:text-ink'}
                >
                  {name === 'posts' ? t('posts') : t('blogs')}
                </Link>
              ))}
            </nav>
            {tab === 'posts' ? (
              <PostResults q={q} supabase={supabase} />
            ) : (
              <BlogResults q={q} supabase={supabase} viewerId={viewerId} />
            )}
          </>
        ) : (
          <p className="px-6 py-10 text-center text-muted">{t('tooMany')}</p>
        )
      ) : (
        <div className="space-y-12 px-6 pt-10">
          <People supabase={supabase} viewerId={viewerId} empty={tHome('noSuggestions')} />
          {(await feature('topics')) && <TopicGrid supabase={supabase} viewerId={viewerId} />}
        </div>
      )}
    </main>
  );
}

async function People({
  supabase,
  viewerId,
  empty,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  viewerId: string | null;
  empty: string;
}) {
  const suggestions = await getSuggestedProfiles(supabase, 8, viewerId);
  const followedIds = await getFollowedIds(
    supabase,
    viewerId,
    suggestions.map((s) => s.profile.id),
  );
  return suggestions.length > 0 ? (
    <WhoToFollow suggestions={suggestions} followedIds={followedIds} signedIn={!!viewerId} />
  ) : (
    <p className="text-muted">{empty}</p>
  );
}
