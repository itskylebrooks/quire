import { Search } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { BlogSidebar } from '@features/blog/blog-sidebar';
import { isBlocking } from '@features/moderation/queries';
import { isModerator, isSuspended } from '@features/moderation/roles';
import { REPOSTS_SHOWN, getBlogReposts } from '@features/reposts/queries';
import { redirectIfRenamed } from '@features/profiles/old-handles';
import { blogPath, ownerListPath, sectionPath } from '@shared/lib/paths';
import { PostList } from '@features/feed/post-card';
import { PagedPostList } from '@features/feed/paged-post-list';
import { loadBlogPage } from '@features/paging/actions';
import {
  getBlog,
  getBlogPage,
  getOwnPublishedPosts,
  getOwnerPosts,
  isFollowing,
} from '@features/posts/queries';
import type { OwnerList } from '@features/posts/types';
import type { FollowTab } from '@features/social/types';
import { TabIndicator } from '@shared/ui/view-transition';
import { getBlogEmailState } from '@features/email/queries';
import { friendIdsAmong } from '@features/friends/queries';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

type Props = {
  handle: string;
  sectionSlug?: string;
  ownerList?: OwnerList;
  search?: string;
  /** The Recommended tab: posts by others the writer recommended. */
  recommended?: boolean;
  /** Open the followers / following / friends dialog (its own address). */
  openList?: FollowTab;
};

export async function BlogPage({
  handle,
  sectionSlug,
  ownerList,
  search,
  recommended,
  openList,
}: Props) {
  const [supabase, viewerId, t, tReposts] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('Blog'),
    getTranslations('Reposts'),
  ]);
  const blog = await getBlog(supabase, handle);
  if (!blog) {
    await redirectIfRenamed(supabase, handle, (current) => {
      const path = ownerList
        ? ownerListPath(current, ownerList)
        : sectionSlug
          ? sectionPath(current, sectionSlug)
          : recommended
            ? `${blogPath(current)}/recommended`
            : openList
              ? `${blogPath(current)}/${openList}`
              : blogPath(current);
      return search ? `${path}?q=${encodeURIComponent(search)}` : path;
    });
    notFound();
  }

  const isOwner = viewerId === blog.profile.id;
  if ((ownerList || openList === 'friends') && !isOwner) notFound();
  const section = sectionSlug ? blog.sections.find((s) => s.slug === sectionSlug) : undefined;
  if (sectionSlug && !section) notFound();

  const [listed, ownerLists, following, blocking, suspended, moderator, email, friends] =
    await Promise.all([
      ownerList
        ? { items: [], nextCursor: null }
        : getBlogPage(supabase, blog.profile.id, { sectionId: section?.id, search }),
      // The Drafts tab: drafts, and above them anything scheduled or hidden by moderators.
      ownerList
        ? Promise.all(
            (['drafts', 'scheduled', 'moderated'] as const).map((name) =>
              getOwnerPosts(supabase, blog.profile.id, name),
            ),
          ).then(([drafts, scheduled, moderated]) => ({ drafts, scheduled, moderated }))
        : null,
      isFollowing(supabase, viewerId, blog.profile.id),
      isBlocking(supabase, viewerId, blog.profile.id),
      isSuspended(blog.profile.id),
      isModerator(),
      isOwner ? null : getBlogEmailState(supabase, viewerId, blog.profile.id),
      isOwner ? new Set<string>() : friendIdsAmong(supabase, viewerId, [blog.profile.id]),
    ]);
  // Tabs: Posts and Recommended on every blog (what the writer recommends is part of it, for
  // anyone to read), and on the writer's own blog, Drafts.
  const reposts = recommended ? await getBlogReposts(supabase, blog.profile) : null;
  const current = ownerList ? 'drafts' : recommended ? 'recommended' : 'posts';
  const tabs = [
    { id: 'posts', href: blogPath(blog.profile.handle), label: t('postsTab') },
    {
      id: 'recommended',
      href: `${blogPath(blog.profile.handle)}/recommended`,
      label: t('recommendedTab'),
    },
    ...(isOwner
      ? [
          {
            id: 'drafts',
            href: ownerListPath(blog.profile.handle, 'drafts'),
            label: t('lists.drafts.title'),
          },
        ]
      : []),
  ];
  const subscriberCount = isOwner
    ? ((await supabase.rpc('email_subscriber_count', { p_author: blog.profile.id })).data ?? 0)
    : 0;
  // The writer's own friends list, counted for their sidebar (the table shows owners only theirs).
  const friendCount = isOwner
    ? ((
        await supabase
          .from('friends')
          .select('friend_id', { count: 'exact', head: true })
          .eq('owner_id', blog.profile.id)
      ).count ?? 0)
    : undefined;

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
        openList={openList}
        viewer={{
          id: viewerId,
          signedIn: !!viewerId,
          isOwner,
          following,
          blocking,
          moderator,
          email,
          friend: friends.has(blog.profile.id),
        }}
        subscriberCount={subscriberCount}
        friendCount={friendCount}
      />
      <main className="min-h-screen border-line md:border-x">
        {suspended && !isOwner && (
          <p role="status" className="border-b border-line px-6 py-4 text-sm text-muted">
            {t('suspended')}
          </p>
        )}
        {tabs.length > 1 && (
          <nav
            className="flex justify-center gap-8 border-b border-line px-6 text-[15px]"
            aria-label={t('tabs')}
          >
            {tabs.map((tab) => (
              <Link
                key={tab.id}
                href={tab.href}
                className={tabClass(current === tab.id)}
                aria-current={current === tab.id ? 'page' : undefined}
              >
                {tab.label}
                {current === tab.id && <TabIndicator bar="blog-tabs" />}
              </Link>
            ))}
          </nav>
        )}
        {heading && <h2 className="px-6 pt-6 text-2xl font-bold">{heading}</h2>}
        {!ownerList && !reposts && (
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
        {ownerLists ? (
          <>
            {(['scheduled', 'moderated'] as const)
              .filter((name) => ownerLists[name].length > 0)
              .map((name) => (
                <section key={name} id={name} aria-labelledby={`${name}-title`}>
                  <h2 id={`${name}-title`} className="px-6 pt-6 text-sm font-semibold text-muted">
                    {t(`lists.${name}.title`)}
                  </h2>
                  <PostList posts={ownerLists[name]} ownerView empty="" />
                </section>
              ))}
            <section id="drafts" aria-labelledby="drafts-title">
              {(ownerLists.scheduled.length > 0 || ownerLists.moderated.length > 0) && (
                <h2 id="drafts-title" className="px-6 pt-6 text-sm font-semibold text-muted">
                  {t('lists.drafts.title')}
                </h2>
              )}
              <PostList posts={ownerLists.drafts} ownerView empty={t('lists.drafts.empty')} />
            </section>
          </>
        ) : reposts ? (
          <>
            <PostList posts={reposts} empty={tReposts('empty')} noRecommender />
            {reposts.length === REPOSTS_SHOWN && (
              <p className="px-6 py-6 text-center text-sm text-muted">
                {tReposts('showingLatest', { count: REPOSTS_SHOWN })}
              </p>
            )}
          </>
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
