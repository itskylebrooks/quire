import { getTranslations } from 'next-intl/server';

import { PagedPostList } from '@features/feed/paged-post-list';
import { loadSearchPage } from '@features/paging/actions';
import { getFollowedIds } from '@features/social/queries';
import { ProfileRow } from '@features/social/profile-row';
import type { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { searchBlogs, searchPostsPage } from './queries';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Posts matching a query, best first, with more on demand. */
export async function PostResults({ q, supabase }: { q: string; supabase: Supabase }) {
  const [page, t] = await Promise.all([searchPostsPage(supabase, q), getTranslations('Search')]);
  return (
    <PagedPostList
      key={q}
      initial={page.items}
      initialCursor={page.nextCursor}
      loadMore={loadSearchPage.bind(null, q)}
      empty={t('noPosts', { q })}
    />
  );
}

/** Blogs whose name or handle matches, each with Follow. */
export async function BlogResults({
  q,
  supabase,
  viewerId,
}: {
  q: string;
  supabase: Supabase;
  viewerId: string | null;
}) {
  const [blogs, t] = await Promise.all([searchBlogs(supabase, q), getTranslations('Search')]);
  if (blogs.length === 0)
    return <p className="px-6 py-10 text-center text-muted">{t('noBlogs', { q })}</p>;
  const followed = await getFollowedIds(
    supabase,
    viewerId,
    blogs.map((blog) => blog.id),
  );
  return (
    <ul>
      {blogs.map((profile) => (
        <ProfileRow
          key={profile.id}
          profile={profile}
          viewerFollows={followed.has(profile.id)}
          viewerId={viewerId}
        />
      ))}
    </ul>
  );
}
