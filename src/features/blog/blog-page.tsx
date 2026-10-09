import { Search } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { BlogSidebar } from '@features/blog/blog-sidebar';
import { isBlocking } from '@features/moderation/queries';
import { isModerator, isSuspended } from '@features/moderation/roles';
import { countReposts } from '@features/reposts/queries';
import { redirectIfRenamed } from '@features/profiles/old-handles';
import { blogPath, ownerListPath, sectionPath } from '@shared/lib/paths';
import { PostList } from '@features/feed/post-card';
import { PagedPostList } from '@features/feed/paged-post-list';
import { loadBlogPage } from '@features/paging/actions';
import {
  getBlog,
  getBlogPage,
  getOwnerCounts,
  getOwnPublishedPosts,
  getOwnerPosts,
  isFollowing,
} from '@features/posts/queries';
import type { OwnerList } from '@features/posts/types';
import { TabIndicator } from '@shared/ui/view-transition';
import { getBlogEmailState } from '@features/email/queries';
import { friendIdsAmong } from '@features/friends/queries';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

type Props = { handle: string; sectionSlug?: string; ownerList?: OwnerList; search?: string };

/** The writer's own lists, as tabs on the Drafts page ("Hidden by moderators" only when needed). */
const OWNER_LISTS: OwnerList[] = ['drafts', 'scheduled', 'moderated'];

export async function BlogPage({ handle, sectionSlug, ownerList, search }: Props) {
  const [supabase, viewerId, t] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('Blog'),
  ]);
  const blog = await getBlog(supabase, handle);
  if (!blog) {
    await redirectIfRenamed(supabase, handle, (current) => {
      const path = ownerList
        ? ownerListPath(current, ownerList)
        : sectionSlug
          ? sectionPath(current, sectionSlug)
          : blogPath(current);
      return search ? `${path}?q=${encodeURIComponent(search)}` : path;
    });
    notFound();
  }

  const isOwner = viewerId === blog.profile.id;
  if (ownerList && !isOwner) notFound();
  const section = sectionSlug ? blog.sections.find((s) => s.slug === sectionSlug) : undefined;
  if (sectionSlug && !section) notFound();

  const [
    listed,
    ownerCounts,
    following,
    blocking,
    repostCount,
    suspended,
    moderator,
    email,
    friends,
  ] = await Promise.all([
    ownerList
      ? getOwnerPosts(supabase, blog.profile.id, ownerList).then((items) => ({
          items,
          nextCursor: null,
        }))
      : getBlogPage(supabase, blog.profile.id, { sectionId: section?.id, search }),
    isOwner ? getOwnerCounts(supabase, blog.profile.id) : null,
    isFollowing(supabase, viewerId, blog.profile.id),
    isBlocking(supabase, viewerId, blog.profile.id),
    countReposts(supabase, blog.profile.id),
    isSuspended(blog.profile.id),
    isModerator(),
    isOwner ? null : getBlogEmailState(supabase, viewerId, blog.profile.id),
    isOwner ? new Set<string>() : friendIdsAmong(supabase, viewerId, [blog.profile.id]),
  ]);
  const subscriberCount = isOwner
    ? ((await supabase.rpc('email_subscriber_count', { p_author: blog.profile.id })).data ?? 0)
    : 0;

  // Suspended: readers see nothing, but the author still sees what they published.
  const list =
    suspended && isOwner && !ownerList && !section && !search
      ? { items: await getOwnPublishedPosts(supabase, blog.profile.id), nextCursor: null }
      : listed;
  const heading = section?.title;
  const tabClass = (current: boolean) =>
    `relative py-5 ${current ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  return (
    <div className="mx-auto grid max-w-[960px] md:grid-cols-[300px_1fr]">
      <BlogSidebar
        blog={
          // A suspended blog keeps its name, but not its links, sections or bio, for readers.
          suspended && !isOwner && !moderator
            ? {
                ...blog,
                profile: { ...blog.profile, bio: '' },
                settings: { ...blog.settings, website: null },
                sections: [],
                links: [],
              }
            : blog
        }
        active={{ section: sectionSlug }}
        viewer={{
          signedIn: !!viewerId,
          isOwner,
          following,
          blocking,
          moderator,
          email,
          friend: friends.has(blog.profile.id),
        }}
        repostCount={repostCount}
        subscriberCount={subscriberCount}
      />
      <main className="min-h-screen border-line md:border-x">
        {suspended && !isOwner && (
          <p role="status" className="border-b border-line px-6 py-4 text-sm text-muted">
            {t('suspended')}
          </p>
        )}
        {ownerList && ownerCounts && (
          <nav
            className="flex gap-6 border-b border-line px-6 text-[15px]"
            aria-label={t('yourPosts')}
          >
            {OWNER_LISTS.filter(
              (list) => list !== 'moderated' || ownerCounts.moderated > 0 || ownerList === list,
            ).map((list) => (
              <Link
                key={list}
                href={ownerListPath(blog.profile.handle, list)}
                className={tabClass(ownerList === list)}
                aria-current={ownerList === list ? 'page' : undefined}
              >
                {t(`lists.${list}.title`)}
                {ownerCounts[list] > 0 && (
                  <span className="ml-1.5 text-muted">{ownerCounts[list]}</span>
                )}
                {ownerList === list && <TabIndicator bar="owner-lists" />}
              </Link>
            ))}
          </nav>
        )}
        {heading && <h2 className="px-6 pt-6 text-2xl font-bold">{heading}</h2>}
        {!ownerList && (
          <form className="border-b border-line px-6 py-4" role="search">
            <label className="flex items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition-colors focus-within:border-accent">
              <Search size={16} className="text-muted" aria-hidden />
              <input
                name="q"
                defaultValue={search}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchLabel')}
                className="w-full bg-transparent outline-none placeholder:text-muted"
                type="search"
              />
            </label>
          </form>
        )}
        {ownerList ? (
          <PostList posts={list.items} ownerView empty={t(`lists.${ownerList}.empty`)} />
        ) : (
          <PagedPostList
            key={`${section?.id ?? ''}|${search ?? ''}`}
            initial={list.items}
            initialCursor={list.nextCursor}
            loadMore={loadBlogPage.bind(null, blog.profile.id, section?.id ?? null, search ?? null)}
            showPin={!section && !search}
            empty={search ? t('noMatches') : t('noPosts')}
          />
        )}
      </main>
    </div>
  );
}
