import { ArrowUpRight, Globe, Rss } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { Blog, OwnerCounts, OwnerList } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { blogPath, ownerListPath, sectionPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { ModerationMenu } from '@features/moderation/moderation-menu';
import { NewPhotoPostButton } from '@features/editor/new-photo-post-button';
import { FriendButton } from '@features/friends/friend-button';
import { FollowButton } from '@features/social/follow-button';
import { SubscribeBox } from '@features/email/subscribe-box';

type Props = {
  blog: Blog;
  /** Which menu entry is current: a section slug, an owner list, or nothing for "All posts". */
  active?: { section?: string; list?: OwnerList };
  viewer: {
    signedIn: boolean;
    isOwner: boolean;
    following: boolean;
    blocking: boolean;
    moderator: boolean;
    /** Whether new posts from this blog reach the viewer by email (null: not offered). */
    email: { muted: boolean } | null;
    /** On the viewer's own friends list (only they see this). */
    friend: boolean;
  };
  ownerCounts: OwnerCounts | null;
  repostCount: number;
  /** Confirmed email-only subscribers, for the owner. */
  subscriberCount?: number;
};

const OWNER_LISTS: OwnerList[] = ['scheduled', 'drafts', 'moderated'];

const bold = (chunks: React.ReactNode) => <b className="font-semibold text-ink">{chunks}</b>;

export function BlogSidebar({
  blog,
  active = {},
  viewer,
  ownerCounts,
  repostCount,
  subscriberCount = 0,
}: Props) {
  const t = useTranslations('Blog');
  const tSub = useTranslations('Subscribe');
  const { profile, stats, settings } = blog;
  const isAll = !active.section && !active.list;
  const itemClass = (current: boolean) => (current ? 'text-ink' : 'text-muted hover:text-ink');

  return (
    <aside className="px-6 py-8 md:sticky md:top-[50px] md:self-start">
      <Avatar profile={profile} size={120} />
      <h1 className="mt-5 text-2xl font-bold">{profileName(profile)}</h1>
      {profile.displayName && <p className="text-xl text-muted">@{profile.handle}</p>}
      <div className="mt-5 flex items-center gap-2">
        {viewer.isOwner ? (
          <>
            <Link
              href="/write"
              className="inline-block rounded-lg border border-ink/70 px-6 py-2 text-sm font-medium hover:bg-ink hover:text-canvas"
            >
              {t('newPost')}
            </Link>
            <NewPhotoPostButton
              label={t('newPhotoPost')}
              iconSize={17}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-ink/70 hover:bg-ink hover:text-canvas"
            />
          </>
        ) : (
          <>
            {viewer.blocking ? (
              <p className="text-sm text-muted">{t('blocked')}</p>
            ) : (
              <FollowButton
                profileId={profile.id}
                initiallyFollowing={viewer.following}
                signedIn={viewer.signedIn}
                email={viewer.email}
              />
            )}
            {viewer.signedIn && !viewer.blocking && (
              <FriendButton profileId={profile.id} initiallyFriend={viewer.friend} />
            )}
            <ModerationMenu
              target={{ type: 'profile', id: profile.id }}
              profile={profile}
              initiallyBlocked={viewer.blocking}
              signedIn={viewer.signedIn}
              moderator={viewer.moderator}
            />
          </>
        )}
      </div>
      {(profile.bio || settings.website) && (
        <div className="mt-6 space-y-2 border-t border-line pt-5 text-sm">
          {profile.bio && <p className="text-[16px] leading-relaxed">{profile.bio}</p>}
          {settings.website && (
            <a
              href={settings.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex items-center gap-1.5 text-muted hover:text-ink"
            >
              <Globe size={14} aria-hidden />
              {settings.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </a>
          )}
        </div>
      )}
      <p className="mt-5 flex gap-4 border-y border-line py-4 text-sm text-muted">
        <Link
          href={`${blogPath(profile.handle)}/followers`}
          className="transition-colors hover:text-ink"
        >
          {t.rich('followers', { count: stats.followers, b: bold })}
        </Link>
        <Link
          href={`${blogPath(profile.handle)}/following`}
          className="transition-colors hover:text-ink"
        >
          {t.rich('following', { count: stats.following, b: bold })}
        </Link>
        <span>{t.rich('posts', { count: stats.posts, b: bold })}</span>
        {repostCount > 0 && (
          <Link
            href={`${blogPath(profile.handle)}/recommended`}
            className="transition-colors hover:text-ink"
          >
            {t.rich('reposts', { count: repostCount, b: bold })}
          </Link>
        )}
      </p>
      {ownerCounts && (
        <nav
          className="mt-5 flex flex-col gap-2 border-b border-line pb-5 text-sm"
          aria-label={t('yourPosts')}
        >
          {OWNER_LISTS.filter((list) => list !== 'moderated' || ownerCounts.moderated > 0).map(
            (list) => (
              <Link
                key={list}
                href={ownerListPath(profile.handle, list)}
                className={`flex justify-between ${itemClass(active.list === list)}`}
              >
                {t(`lists.${list}.title`)} <span>{ownerCounts[list]}</span>
              </Link>
            ),
          )}
        </nav>
      )}
      <nav className="mt-5 flex flex-col gap-2 text-sm" aria-label={t('blogNav')}>
        <Link href={blogPath(profile.handle)} className={itemClass(isAll)}>
          {t('allPosts')}
        </Link>
        {settings.showSections &&
          blog.sections.map((section) => (
            <Link
              key={section.id}
              href={sectionPath(profile.handle, section.slug)}
              className={itemClass(active.section === section.slug)}
            >
              {section.title}
            </Link>
          ))}
        {blog.links.map((link) =>
          link.url.startsWith('/') ? (
            <Link key={link.id} href={link.url} className={itemClass(false)}>
              {link.title}
            </Link>
          ) : (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-0.5 ${itemClass(false)}`}
            >
              {link.title} <ArrowUpRight size={14} aria-hidden />
              <span className="sr-only">{t('newTab')}</span>
            </a>
          ),
        )}
      </nav>
      <a
        href={`${blogPath(profile.handle)}/rss`}
        className="mt-6 inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
      >
        <Rss size={13} aria-hidden /> {t('rss')}
      </a>
      {viewer.isOwner && subscriberCount > 0 && (
        <p className="mt-3 text-xs text-muted">{tSub('count', { count: subscriberCount })}</p>
      )}
      {!viewer.signedIn && <SubscribeBox authorId={profile.id} />}
    </aside>
  );
}
