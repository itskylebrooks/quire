import { Search } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { AccountGone } from '@features/blog/account-gone';
import { BlogSidebar } from '@features/blog/blog-sidebar';
import { getBlog, getBlogPage, getSectionCounts } from '@features/blog/queries';
import { type SectionChoice, SectionPicker } from '@features/blog/section-picker';
import { isBlocking } from '@features/moderation/queries';
import { isModerator, isSuspended } from '@features/moderation/roles';
import { RECOMMENDATIONS_SHOWN, getBlogRecommendations } from '@features/recommendations/queries';
import { isRetiredHandle, redirectIfRenamed } from '@features/profiles/old-handles';
import { blogPath, ownerListPath, sectionPath } from '@shared/lib/paths';
import { PostList } from '@features/feed/post-card';
import { PagedPostList } from '@features/feed/paged-post-list';
import { loadBlogPage } from '@features/paging/actions';
import { getOwnerPosts, getOwnPublishedPosts } from '@features/posts/queries';
import { isFollowing } from '@features/social/queries';
import type { OwnerList } from '@features/posts/types';
import type { FollowList } from '@features/social/types';
import { TabIndicator } from '@shared/ui/view-transition';
import { friendState } from '@features/friends/queries';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

/** The blog by its handle, once per request: its page and its metadata both ask for it. */
export const loadBlog = cache(async (handle: string) =>
  getBlog(await createSupabaseServerClient(), handle),
);

type Props = {
  handle: string;
  sectionSlug?: string;
  ownerList?: OwnerList;
  search?: string;
  /** The Recommended tab: posts by others the writer recommended. */
  recommended?: boolean;
  /** Open the followers / following dialog (its own address). */
  openList?: FollowList;
};

export async function BlogPage({
  handle,
  sectionSlug,
  ownerList,
  search,
  recommended,
  openList,
}: Props) {
  const [supabase, viewerId, t, tRecommendations] = await Promise.all([
    createSupabaseServerClient(),
    getViewerId(),
    getTranslations('Blog'),
    getTranslations('Recommendations'),
  ]);
  const blog = await loadBlog(handle);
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
    if (await isRetiredHandle(supabase, handle)) return <AccountGone />;
    notFound();
  }

  const isOwner = viewerId === blog.profile.id;
  if (ownerList && !isOwner) notFound();
  const section = sectionSlug ? blog.sections.find((s) => s.slug === sectionSlug) : undefined;
  if (sectionSlug && !section) notFound();

  const [listed, ownerLists, following, blocking, suspended, moderator, friends] =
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
      friendState(supabase, viewerId, blog.profile.id),
    ]);
  // Tabs: Posts and Recommended on every blog (what the writer recommends is part of it, for
  // anyone to read), and on the writer's own blog, Drafts.
  const recommendations = recommended ? await getBlogRecommendations(supabase, blog.profile) : null;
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

  // Suspended: readers see nothing, but the author still sees what they published.
  const list =
    suspended && isOwner && !ownerList && !section && !search
      ? { items: await getOwnPublishedPosts(supabase, blog.profile.id), nextCursor: null }
      : listed;
  // The sections a reader may pick from, in the search field's menu: none on a suspended page
  // (for readers) or when the writer keeps them out of sight. Picking one keeps the search.
  const sections =
    (suspended && !isOwner && !moderator) || !blog.settings.showSections ? [] : blog.sections;
  const query = search ? `?q=${encodeURIComponent(search)}` : '';
  const counts =
    sections.length > 0 && !ownerList && !recommended
      ? await getSectionCounts(supabase, blog.profile.id)
      : null;
  const choices: SectionChoice[] = counts
    ? [
        {
          href: blogPath(blog.profile.handle) + query,
          label: t('allPosts'),
          count: counts.all,
          current: !section,
        },
        ...sections.map((s) => ({
          href: sectionPath(blog.profile.handle, s.slug) + query,
          label: s.title,
          count: counts.bySection.get(s.id) ?? 0,
          current: s.id === section?.id,
          friendsOnly: s.audience === 'friends',
        })),
      ]
    : [];
  const heading = section?.title;
  const tabClass = (current: boolean) =>
    `relative py-3 ${current ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  return (
    <div className="mx-auto grid max-w-wide md:grid-cols-[300px_1fr]">
      <BlogSidebar
        blog={
          // A suspended blog keeps its name, but not its links, sections or bio, for readers.
          suspended && !isOwner && !moderator
            ? {
                ...blog,
                profile: { ...blog.profile, bio: '' },
                settings: { ...blog.settings, links: [] },
                sections: [],
              }
            : blog
        }
        openList={openList}
        viewer={{
          id: viewerId,
          signedIn: !!viewerId,
          isOwner,
          following,
          blocking,
          moderator,
          friend: friends,
        }}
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
                prefetch={false}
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
        {/* The menu in the search field names the section; the heading is for screen readers then. */}
        {heading && (
          <h2 className={choices.length > 0 ? 'sr-only' : 'px-6 pt-6 text-2xl font-bold'}>
            {heading}
          </h2>
        )}
        {!ownerList && !recommendations && (
          // Searches the section shown (the form keeps the address), or the whole page.
          <form className="border-b border-line px-6 py-4" role="search">
            {/* Lit while typing, not while the section menu is open. */}
            <div className="flex items-stretch rounded-full border border-line transition-colors has-[input:focus]:border-accent">
              {choices.length > 0 && <SectionPicker choices={choices} />}
              <label className="flex min-w-0 flex-1 items-center gap-2 px-4 py-2 text-sm">
                <Search size={16} className="shrink-0 text-muted" aria-hidden />
                <input
                  name="q"
                  defaultValue={search}
                  placeholder={t('searchPlaceholder')}
                  aria-label={t('searchLabel')}
                  className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted"
                  type="search"
                />
              </label>
            </div>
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
        ) : recommendations ? (
          <>
            <PostList posts={recommendations} empty={tRecommendations('empty')} noRecommender />
            {recommendations.length === RECOMMENDATIONS_SHOWN && (
              <p className="px-6 py-6 text-center text-sm text-muted">
                {tRecommendations('showingLatest', { count: RECOMMENDATIONS_SHOWN })}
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
