import { ArrowUpRight, Globe, Rss } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { Blog } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { blogPath, sectionPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { ModerationMenu } from '@features/moderation/moderation-menu';
import { FriendButton } from '@features/friends/friend-button';
import { FollowButton } from '@features/social/follow-button';
import { SubscribeBox } from '@features/email/subscribe-box';

type Props = {
  blog: Blog;
  /** The section being shown, or nothing for "All posts". */
  active?: { section?: string };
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
  repostCount: number;
  /** Confirmed email-only subscribers, for the owner. */
  subscriberCount?: number;
};

const bold = (chunks: React.ReactNode) => <b className="font-semibold text-ink">{chunks}</b>;

/**
 * Who writes the blog and how to find your way around it, the same for its writer as for readers
 * (new posts start from the header; drafts and scheduled posts are on the Drafts page). Spacing,
 * not rules, separates the parts.
 */
export function BlogSidebar({
  blog,
  active = {},
  viewer,
  repostCount,
  subscriberCount = 0,
}: Props) {
  const t = useTranslations('Blog');
  const tSub = useTranslations('Subscribe');
  const { profile, stats, settings } = blog;
  const itemClass = (current: boolean) =>
    `transition-colors ${current ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  return (
    <aside className="px-6 py-8 md:sticky md:top-[50px] md:self-start">
      <Avatar profile={profile} size={88} />
      <h1 className="mt-4 text-[22px] font-bold leading-tight">{profileName(profile)}</h1>
      {profile.displayName && <p className="text-muted">@{profile.handle}</p>}

      {!viewer.isOwner && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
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
        </div>
      )}

      {profile.bio && <p className="mt-4 text-[15px] leading-relaxed">{profile.bio}</p>}
      {settings.website && (
        <a
          href={settings.website}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-2 flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <Globe size={14} aria-hidden />
          {settings.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
        </a>
      )}

      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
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
      {viewer.isOwner && subscriberCount > 0 && (
        <p className="mt-1 text-sm text-muted">{tSub('count', { count: subscriberCount })}</p>
      )}

      <nav className="mt-7 flex flex-col gap-2 text-sm" aria-label={t('blogNav')}>
        <Link href={blogPath(profile.handle)} className={itemClass(!active.section)}>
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
      {!viewer.signedIn && <SubscribeBox authorId={profile.id} />}
    </aside>
  );
}
