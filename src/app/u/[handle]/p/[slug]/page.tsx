import { PenLine } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTimeZone, getTranslations } from 'next-intl/server';
import { Suspense, cache } from 'react';

import { RelatedPosts } from '@features/article/related-posts';
import { AccountGone } from '@features/blog/account-gone';
import { ShareButton } from '@features/article/share-button';
import { PhotoPostBody } from '@features/photos/photo-post-body';
import { excerptLine } from '@features/posts/excerpt';
import { updatedAt } from '@features/posts/reading-time';
import { RecommendButton } from '@features/recommendations/recommend-button';
import { getRecommendationState } from '@features/recommendations/queries';
import { SaveButton } from '@features/saved/save-button';
import { isSaved } from '@features/saved/queries';
import { isRetiredHandle, redirectIfRenamed } from '@features/profiles/old-handles';
import { OPERATOR } from '@features/legal/operator';
import { ModerationMenu } from '@features/moderation/moderation-menu';
import { isModerator } from '@features/moderation/roles';
import { CONTENT_RULES, type ContentRule } from '@features/moderation/schema';
import { getTopicName } from '@features/topics/topic-names';
import { topicPath } from '@features/topics/types';
import { feature } from '@shared/lib/features-server';
import { isBlocking } from '@features/moderation/queries';
import { ReadTracker } from '@features/article/read-tracker';
import { ViewTracker } from '@features/article/view-tracker';
import { CommentsSection } from '@features/comments/comments-section';
import { getComments } from '@features/comments/queries';
import { PostBody } from '@features/posts/post-body';
import { getReadablePost, getRelatedPosts } from '@features/posts/queries';
import { isFollowing } from '@features/social/queries';
import { profileName } from '@features/profiles/types';
import { getReactions } from '@features/reactions/queries';
import { PostReactions } from '@features/reactions/post-reactions';
import { ReactionsBar } from '@features/reactions/reactions-bar';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath, editorPath, postPath } from '@shared/lib/paths';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';
import { getViewer } from '@features/profiles/viewer';
import { Avatar } from '@features/profiles/avatar';
import { OfficialMark } from '@features/profiles/official-mark';
import { FollowButton } from '@features/social/follow-button';

type Props = { params: Promise<{ handle: string; slug: string }> };

// Everything on this page reads with the post's address, which is what opens a hidden post's
// comments, reactions and topics (and changes nothing for a public one).
const loadPost = cache(async (handle: string, slug: string) =>
  getReadablePost(await createSupabaseServerClient(), handle, slug),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, slug } = await params;
  const post = await loadPost(handle, slug);
  if (!post) return {};
  const { settings } = post;
  const indexable = post.authorSearchable && post.audience === 'public';
  return {
    title: post.title,
    description: excerptLine(post.excerpt),
    robots: indexable ? undefined : { index: false, follow: false },
    alternates: {
      canonical: postPath(post.author.handle, post.slug),
      types: { 'application/rss+xml': `${blogPath(post.author.handle)}/rss` },
    },
    openGraph: {
      siteName: 'Quire',
      url: postPath(post.author.handle, post.slug),
      title: settings.socialTitle ?? post.title,
      description: settings.socialDescription ?? excerptLine(post.excerpt),
      type: 'article',
      publishedTime: post.liveAt ?? undefined,
      images: [settings.socialImageUrl ?? post.coverUrl].filter((url): url is string => !!url),
    },
  };
}

export default async function PostPage({ params }: Props) {
  const { handle, slug } = await params;
  const post = await loadPost(handle, slug);
  if (!post) {
    const supabase = await createSupabaseServerClient();
    await redirectIfRenamed(supabase, handle, (current) => postPath(current, slug));
    if (await isRetiredHandle(supabase, handle)) return <AccountGone />;
    notFound();
  }

  // Who is reading comes from the session (no query), so everything below asks the database in
  // one round instead of two: the reader's profile alongside what depends on who they are.
  const [supabase, viewerId] = await Promise.all([createSupabaseServerClient(), getViewerId()]);
  const [
    viewer,
    moderator,
    t,
    tCard,
    tRules,
    locale,
    format,
    topicName,
    showTopics,
    timeZone,
    reactions,
    comments,
    following,
    blocking,
    recommendations,
    saved,
  ] = await Promise.all([
    getViewer(),
    isModerator(),
    getTranslations('Article'),
    getTranslations('PostCard'),
    getTranslations('Moderation.reasons'),
    getLocale(),
    getFormatter(),
    getTopicName(),
    feature('topics'),
    getTimeZone(),
    getReactions(supabase, post.id, viewerId),
    getComments(supabase, post.id, viewerId),
    isFollowing(supabase, viewerId, post.author.id),
    isBlocking(supabase, viewerId, post.author.id),
    getRecommendationState(supabase, post.id, viewerId),
    isSaved(supabase, post.id, viewerId),
  ]);
  const isOwner = viewer?.id === post.author.id;
  // Only public posts can be recommended, and never by their author.
  const recommendable = !isOwner && post.audience === 'public';
  const reactionsOpen = post.settings.reactionsEnabled;
  const commentsOpen = post.settings.commentsEnabled;
  const updated = updatedAt(post.liveAt, post.editedAt);
  const reactionTotal = reactions.reduce((total, entry) => total + entry.count, 0);

  return (
    <main className="mx-auto max-w-column px-4 pb-24 pt-14">
      <ViewTracker postId={post.id} />
      <header className="flex items-center gap-3">
        <Link
          href={blogPath(post.author.handle)}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <Avatar profile={post.author} size={48} />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-lg font-bold">
              <span className="truncate">{profileName(post.author)}</span>
              <OfficialMark profile={post.author} />
            </span>
            {post.author.displayName && (
              <span className="block text-muted">@{post.author.handle}</span>
            )}
          </span>
        </Link>
        {isOwner ? (
          <Link
            href={editorPath(post.id)}
            className="flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:border-ink/70"
          >
            <PenLine size={16} aria-hidden /> {t('edit')}
          </Link>
        ) : (
          <>
            {!blocking && (
              <FollowButton
                profileId={post.author.id}
                initiallyFollowing={following}
                signedIn={!!viewer}
              />
            )}
            <ModerationMenu
              target={{ type: 'post', id: post.id }}
              profile={post.author}
              initiallyBlocked={blocking}
              signedIn={!!viewer}
              moderator={moderator}
            />
          </>
        )}
      </header>
      <p className="mt-6 text-muted">
        {post.liveAt && formatPostDate(new Date(post.liveAt), { locale, timeZone })}
        {post.liveAt && ' · '}
        {post.photos
          ? tCard('photos', { count: post.photos.count })
          : t('minRead', { count: post.readingMinutes })}
        {updated && (
          <>
            {' · '}
            <time
              dateTime={updated}
              title={format.dateTime(new Date(updated), { dateStyle: 'long', timeStyle: 'short' })}
            >
              {t('updated', { date: formatPostDate(new Date(updated), { locale, timeZone }) })}
            </time>
          </>
        )}
      </p>
      <h1 className="post-title mb-[30px] mt-2">{post.title}</h1>
      {post.moderation && (
        <div
          role="status"
          className="mb-8 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm"
        >
          <b>
            {post.moderation.state === 'removed' ? t('moderatedRemoved') : t('moderatedPending')}
          </b>{' '}
          {isOwner ? t('onlyYou') : t('youModerate')}
          {(CONTENT_RULES as readonly string[]).includes(post.moderation.rule) && (
            <> {t('rule', { rule: tRules(post.moderation.rule as ContentRule) })}</>
          )}
          {post.moderation.reason && <> {t('reason', { reason: post.moderation.reason })}</>}
          {isOwner && post.moderation.state === 'removed' && (
            <> {t('appeal', { email: OPERATOR.contact })}</>
          )}
        </div>
      )}
      {/* The bar below and the photos (a double tap likes them) share the post's reactions. */}
      <PostReactions postId={post.id} initial={reactionsOpen ? reactions : null}>
        {post.photos ? (
          <PhotoPostBody photos={post.photos} label={post.title} />
        ) : (
          <PostBody content={post.content} publicFiles={post.audience === 'public'} />
        )}
        {!isOwner && <ReadTracker postId={post.id} words={post.wordCount} />}
        {post.topics.length > 0 && showTopics && (
          <ul className="mt-10 flex flex-wrap gap-2" aria-label={t('topics')}>
            {post.topics.map((topic) => (
              <li key={topic.slug}>
                <Link
                  href={topicPath(topic.slug)}
                  className="block rounded-full border border-line px-3 py-1 text-sm text-muted transition-colors hover:text-ink"
                >
                  {topicName(topic)}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-10 flex flex-wrap gap-x-2 text-[13px] text-muted">
          {/* Views are the author's alone; the rest only when there's something to count. */}
          {[
            <span key="author">@{post.author.handle}</span>,
            post.liveAt && (
              <time key="date" dateTime={post.liveAt}>
                {format.dateTime(new Date(post.liveAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
            ),
            post.viewCount !== null && (
              <span key="views">{t('views', { count: post.viewCount })}</span>
            ),
            reactionTotal > 0 && (
              <span key="reactions">{t('reactions', { count: reactionTotal })}</span>
            ),
            recommendations.count > 0 && (
              <span key="recommendations">
                {t('recommendations', { count: recommendations.count })}
              </span>
            ),
            comments.length > 0 && (
              <a key="replies" href="#comments">
                {t('replies', { count: comments.length })}
              </a>
            ),
            post.audience === 'friends' && <span key="friends">{t('friendsNote')}</span>,
          ]
            .filter(Boolean)
            .flatMap((item, index) => (index === 0 ? [item] : [<span key={index}>·</span>, item]))}
        </p>
        {/* A Friends post isn't for passing on: its link opens only for the friends list. */}
        {(post.audience === 'public' || !isOwner) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {post.audience === 'public' && <ShareButton title={post.title} />}
            {recommendable && (
              <RecommendButton
                postId={post.id}
                initialCount={recommendations.count}
                initiallyRecommended={recommendations.recommended}
                signedIn={!!viewer}
              />
            )}
            {!isOwner && (
              <SaveButton
                postId={post.id}
                slug={post.slug}
                initiallySaved={saved}
                signedIn={!!viewer}
              />
            )}
          </div>
        )}

        {reactionsOpen && <ReactionsBar />}
      </PostReactions>
      {/* Read next takes three trips to the database of its own; the article doesn't wait for it. */}
      <Suspense fallback={null}>
        <ReadNext postId={post.id} />
      </Suspense>
      <CommentsSection
        postId={post.id}
        comments={comments}
        viewer={viewer}
        postAuthorId={post.author.id}
        open={commentsOpen}
        moderator={moderator}
      />
    </main>
  );
}

/** "Read next", streamed in after the article. */
async function ReadNext({ postId }: { postId: string }) {
  const posts = await getRelatedPosts(await createSupabaseServerClient(), { id: postId });
  return <RelatedPosts posts={posts} />;
}
