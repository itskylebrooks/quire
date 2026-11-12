import {
  Camera,
  Eye,
  MessageSquare,
  PenLine,
  Smile,
  Sparkles,
  ThumbsUp,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useFormatter, useLocale, useTimeZone, useTranslations } from 'next-intl';

import { PhotoCarousel } from '@features/photos/photo-carousel';
import { PhotoDescription } from '@features/photos/photo-description';
import { PostReactions } from '@features/reactions/post-reactions';
import { ReactionsBar } from '@features/reactions/reactions-bar';
import { SaveIcon } from '@features/saved/save-icon';
import type { PostSummary } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath, editorPath, postPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { OfficialMark } from '@features/profiles/official-mark';
import { topicPath, useTopicName } from '@features/topics/types';
import { IfFeature } from '@shared/ui/features';

/**
 * `ownerView` (the writer's Drafts and Scheduled tabs) links drafts to the editor, marks each
 * post's type, and leaves out public counters.
 * `showPin` marks the pinned post; only the author's own blog does that, so a pin never reads as
 * a promoted placement in shared feeds.
 * `eager`: the first card of a list; its image loads at once, ahead of the rest (it's usually
 * the page's largest paint, and lazy it came last).
 * None of a card's links preload their page: a feed has dozens, and each preload is a server
 * render that would run the moment the card scrolled into view (docs/decisions.md).
 */
export function PostCard({
  post,
  ownerView = false,
  showPin = false,
  noRecommender = false,
  eager = false,
}: {
  post: PostSummary;
  ownerView?: boolean;
  showPin?: boolean;
  /** A blog's Recommended tab: whose blog it is says who recommended; only their note shows. */
  noRecommender?: boolean;
  eager?: boolean;
}) {
  const href =
    ownerView && post.status === 'draft'
      ? editorPath(post.id)
      : postPath(post.author.handle, post.slug);
  const t = useTranslations('PostCard');
  const locale = useLocale();
  const timeZone = useTimeZone();
  const format = useFormatter();
  const topicName = useTopicName();
  const becauseTopic = post.because?.kind === 'topic' ? post.because.topic : null;
  const canSave = !ownerView && post.saved !== null && post.status !== 'draft';
  // Reactions right on the card, where the writer left them on: a friend's photo can be liked
  // where it's seen, by a tap or a double tap on the photo. Not in the writer's own lists.
  const reactions = !ownerView && post.status === 'published' ? post.reactions : null;
  const note = post.recommended?.note ?? null;
  const recommendedBy = (() => {
    if (!post.recommended) return null;
    const [first, second] = post.recommended.by;
    const who = (person: typeof first) => (chunks: ReactNode) => (
      <Link
        prefetch={false}
        href={blogPath(person!.handle)}
        className="font-semibold hover:text-ink"
      >
        {chunks}
      </Link>
    );
    return second
      ? t.rich('recommendedByMany', {
          name: profileName(first!),
          second: profileName(second),
          others: post.recommended.count - 2,
          who: who(first),
          who2: who(second),
        })
      : t.rich('recommendedBy', { name: profileName(first!), who: who(first) });
  })();
  const date =
    post.status === 'scheduled' && post.liveAt && Date.parse(post.liveAt) > Date.now()
      ? t('goesLive', {
          when: format.dateTime(new Date(post.liveAt), { dateStyle: 'medium', timeStyle: 'short' }),
        })
      : post.liveAt
        ? formatPostDate(new Date(post.liveAt), { locale, timeZone })
        : null;
  const authorAvatar = (size: number) => (
    <Link
      prefetch={false}
      href={blogPath(post.author.handle)}
      className="shrink-0"
      aria-label={profileName(post.author)}
      tabIndex={-1}
    >
      <Avatar profile={post.author} size={size} />
    </Link>
  );
  const meta = (
    <p className="text-[13px] text-muted">
      {/* In the writer's own lists (drafts, scheduled), which kind of post it is. */}
      {ownerView && (
        <span
          title={t(post.format === 'photo' ? 'typePhoto' : 'typeText')}
          className="mr-1.5 inline-block align-[-2px]"
        >
          {post.format === 'photo' ? (
            <Camera size={14} aria-hidden />
          ) : (
            <PenLine size={14} aria-hidden />
          )}
          <span className="sr-only">{t(post.format === 'photo' ? 'typePhoto' : 'typeText')}</span>
        </span>
      )}
      <Link prefetch={false} href={blogPath(post.author.handle)} className="font-semibold text-ink">
        {profileName(post.author)}
      </Link>
      <OfficialMark profile={post.author} size={14} className="ml-1" />
      {date && <> · {date}</>}
      {post.audience === 'friends' && (
        <span className="whitespace-nowrap">
          {' · '}
          <Users size={12} aria-hidden className="inline align-[-1px]" /> {t('friends')}
        </span>
      )}
      {post.topics[0] && !ownerView && (
        <IfFeature name="topics">
          {' · '}
          <Link prefetch={false} href={topicPath(post.topics[0].slug)} className="hover:text-ink">
            {topicName(post.topics[0])}
          </Link>
        </IfFeature>
      )}
      {showPin && post.pinned && <> · {t('pinned')}</>}
    </p>
  );
  const content = (
    <>
      <h2 className="mt-1 break-words font-display text-[21px] font-semibold leading-snug">
        <Link prefetch={false} href={href}>
          {post.title || t('untitled')}
        </Link>
      </h2>
      {post.photos ? (
        // A photo post is read right here: swipe the photos, open the description in place.
        // The title opens the post.
        <>
          <div className="mt-3">
            <PhotoCarousel
              photos={post.photos.items}
              ratio={post.photos.ratio}
              fill={post.photos.fill}
              sizes="(min-width: 721px) 520px, 100vw"
              label={post.title || t('untitled')}
              eager={eager}
            />
          </div>
          {post.photos.description && (
            <div className="mt-2.5">
              <PhotoDescription body={post.photos.body} clamp />
            </div>
          )}
        </>
      ) : (
        post.coverUrl && (
          <Link prefetch={false} href={href} className="mt-3 block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.coverUrl}
              alt=""
              className="w-full rounded-xl"
              loading={eager ? 'eager' : 'lazy'}
              fetchPriority={eager ? 'high' : undefined}
            />
          </Link>
        )
      )}
      {/* A short post is read right here, whole; an article shows its opening. */}
      {post.fullText && !post.photos ? (
        <p className="mt-1.5 whitespace-pre-line font-serif text-[15px] font-light leading-relaxed">
          {post.fullText}
        </p>
      ) : (
        post.excerpt &&
        !post.photos && (
          <p className="mt-1.5 whitespace-pre-line font-serif text-[15px] font-light leading-relaxed">
            {post.excerpt}
          </p>
        )
      )}
    </>
  );
  // Only what there is: no "0" anywhere. Views are the author's alone. Read later sits at the
  // end, on posts that are out and not the reader's own.
  const stats = !ownerView &&
    (reactions ||
      post.commentCount > 0 ||
      post.reactionCount > 0 ||
      post.viewCount !== null ||
      canSave) && (
      <div className="mt-3 flex items-center gap-x-5 gap-y-2 text-[13px] text-muted">
        {reactions && (
          <div className="-my-1 min-w-0">
            <ReactionsBar compact />
          </div>
        )}
        {post.commentCount > 0 && (
          <Link
            prefetch={false}
            href={`${href}#comments`}
            className="flex shrink-0 items-center gap-1.5"
            title={t('commentsTitle')}
            aria-label={t('comments', { count: post.commentCount })}
          >
            <MessageSquare size={16} aria-hidden /> {post.commentCount}
          </Link>
        )}
        {!reactions && post.reactionCount > 0 && (
          <span
            className="flex items-center gap-1.5"
            title={t('reactionsTitle')}
            aria-label={t('reactions', { count: post.reactionCount })}
          >
            <Smile size={16} aria-hidden /> {post.reactionCount}
          </span>
        )}
        {post.viewCount !== null && (
          <span
            className="flex shrink-0 items-center gap-1.5"
            title={t('viewsTitle')}
            aria-label={t('views', { count: post.viewCount })}
          >
            <Eye size={16} aria-hidden /> {post.viewCount}
          </span>
        )}
        {canSave && (
          <SaveIcon
            postId={post.id}
            slug={post.slug}
            title={post.title || t('untitled')}
            initiallySaved={post.saved === true}
          />
        )}
      </div>
    );
  return (
    <article
      className="border-b border-line px-6 py-6"
      style={
        showPin && post.pinned && post.pinColor
          ? { boxShadow: `inset 3px 0 0 ${post.pinColor}` }
          : undefined
      }
    >
      {post.recommended && !post.recommended.note && !noRecommender && (
        <p className="mb-3 flex items-center gap-1.5 pl-[48px] text-[13px] text-muted">
          <ThumbsUp size={14} aria-hidden className="shrink-0" />
          <span>{recommendedBy}</span>
        </p>
      )}
      {post.because && post.because.kind !== 'popular' && (
        <p className="mb-2 flex items-center gap-1.5 pl-[48px] text-[13px] text-muted">
          <Sparkles size={13} aria-hidden />
          <span>
            {post.because.kind === 'friends' ? (
              <>
                <Link
                  prefetch={false}
                  href={blogPath(post.because.user.handle)}
                  className="font-semibold hover:text-ink"
                >
                  {profileName(post.because.user)}
                </Link>{' '}
                {post.because.did === 'commented'
                  ? t('becauseCommented')
                  : post.because.did === 'reposted'
                    ? t('becauseReposted')
                    : t('becauseLiked')}
              </>
            ) : (
              t.rich('becauseTopic', {
                topic: () => (
                  <Link
                    prefetch={false}
                    href={topicPath(becauseTopic!.slug)}
                    className="font-semibold hover:text-ink"
                  >
                    {topicName(becauseTopic!)}
                  </Link>
                ),
              })
            )}
          </span>
        </p>
      )}
      {note ? (
        // A recommendation with a note: the note is the recommender's, the post sits inside it as
        // what they point at, so the two read as one.
        <div className="flex gap-3">
          <Link
            prefetch={false}
            href={blogPath(note.by.handle)}
            className="shrink-0"
            aria-label={profileName(note.by)}
            tabIndex={-1}
          >
            <Avatar profile={note.by} size={36} />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-muted">
              {noRecommender || post.recommended!.by.length < 2
                ? t.rich('recommendedNote', {
                    name: profileName(note.by),
                    who: (chunks) => (
                      <Link
                        prefetch={false}
                        href={blogPath(note.by.handle)}
                        className="font-semibold text-ink"
                      >
                        {chunks}
                      </Link>
                    ),
                  })
                : recommendedBy}
            </p>
            <p className="mt-1 whitespace-pre-line font-serif text-[17px] leading-snug">
              {post.recommended!.by.length > 1 && !noRecommender && (
                <span className="font-semibold">{profileName(note.by)}: </span>
              )}
              {note.text}
            </p>
            <PostReactions postId={post.id} initial={reactions}>
              <div className="mt-3 rounded-2xl border border-line p-4">
                <div className="flex items-center gap-2">
                  {authorAvatar(24)}
                  {meta}
                </div>
                {content}
              </div>
              {stats}
            </PostReactions>
          </div>
        </div>
      ) : (
        <div className="flex gap-3">
          {authorAvatar(36)}
          <PostReactions postId={post.id} initial={reactions}>
            <div className="min-w-0 flex-1">
              {meta}
              {content}
              {stats}
            </div>
          </PostReactions>
        </div>
      )}
    </article>
  );
}

export function PostList({
  posts,
  empty,
  ownerView,
  showPin,
  noRecommender,
}: {
  posts: PostSummary[];
  empty: string;
  ownerView?: boolean;
  showPin?: boolean;
  noRecommender?: boolean;
}) {
  if (posts.length === 0) return <p className="px-6 py-10 text-center text-muted">{empty}</p>;
  return posts.map((post, index) => (
    <PostCard
      key={post.feedKey ?? post.id}
      post={post}
      eager={index === 0}
      ownerView={ownerView}
      showPin={showPin}
      noRecommender={noRecommender}
    />
  ));
}
