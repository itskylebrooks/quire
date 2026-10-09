import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { PagedPostList } from '@features/feed/paged-post-list';
import { loadSearchPage } from '@features/paging/actions';
import { getFollowedIds } from '@features/posts/queries';
import { MAX_QUERY_LENGTH } from '@features/search/query';
import { searchBlogs, searchPostsPage } from '@features/search/queries';
import { ProfileRow } from '@features/social/profile-row';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Search');
  return { title: t('title'), robots: { index: false } };
}

type Props = { searchParams: Promise<{ q?: string | string[]; tab?: string | string[] }> };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams;
  const q = (first(params.q) ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  const tab = first(params.tab) === 'blogs' ? 'blogs' : 'posts';
  const [supabase, viewerId, t] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('Search'),
  ]);

  const tabHref = (next: 'posts' | 'blogs') =>
    `/search?${new URLSearchParams({ q, ...(next === 'blogs' ? { tab: 'blogs' } : {}) })}`;

  return (
    <main className="mx-auto max-w-[640px] pb-16">
      <form action="/search" role="search" className="px-6 pt-10">
        <h1 className="display-heading mb-5 text-[40px]">{t('title')}</h1>
        <label className="flex items-center gap-2 rounded-full border border-line px-4 py-2.5 transition-colors focus-within:border-accent">
          <Search size={18} className="text-muted" aria-hidden />
          <input
            type="search"
            name="q"
            defaultValue={q}
            autoFocus={!q}
            maxLength={MAX_QUERY_LENGTH}
            placeholder={t('placeholder')}
            aria-label={t('label')}
            className="w-full bg-transparent text-[17px] outline-none placeholder:text-muted"
          />
        </label>
        {tab === 'blogs' && <input type="hidden" name="tab" value="blogs" />}
      </form>

      {q ? (
        <>
          <nav
            className="mt-6 flex gap-6 border-b border-line px-6 pb-3 text-[15px]"
            aria-label={t('results')}
          >
            {(['posts', 'blogs'] as const).map((name) => (
              <Link
                key={name}
                href={tabHref(name)}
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
        <p className="px-6 pt-6 text-muted">{t('intro')}</p>
      )}
    </main>
  );
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function PostResults({ q, supabase }: { q: string; supabase: Supabase }) {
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

async function BlogResults({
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
