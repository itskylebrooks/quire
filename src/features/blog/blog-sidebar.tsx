import { Link2, Lock, Rss } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { Blog } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { blogPath, sectionPath } from '@shared/lib/paths';
import { shortAddress } from '@shared/lib/short-address';
import { Avatar } from '@features/profiles/avatar';
import { OfficialMark } from '@features/profiles/official-mark';
import { ModerationMenu } from '@features/moderation/moderation-menu';
import { ProfileActions } from '@features/friends/profile-actions';
import type { FriendState } from '@features/friends/queries';
import { FollowLists } from '@features/social/follow-lists';
import type { FollowList } from '@features/social/types';
import { InviteButton } from '@features/invites/invite-dialog';

type Props = {
  blog: Blog;
  /** The section being shown, or nothing for "All posts". */
  active?: { section?: string };
  viewer: {
    id: string | null;
    signedIn: boolean;
    isOwner: boolean;
    following: boolean;
    blocking: boolean;
    moderator: boolean;
    /** Where the viewer stands with the writer: nothing, a request either way, or friends. */
    friend: FriendState;
  };
  /** The followers / following dialog, opened by its address. */
  openList?: FollowList;
};

const bold = (chunks: React.ReactNode) => <b className="font-semibold text-ink">{chunks}</b>;

/**
 * Who writes the blog and how to find your way around it, the same for its writer as for readers
 * (new posts start from the header; drafts and scheduled posts are on the Drafts page). Spacing,
 * not rules, separates the parts.
 */
export function BlogSidebar({ blog, active = {}, viewer, openList }: Props) {
  const t = useTranslations('Blog');
  const { profile, stats, settings } = blog;
  const itemClass = (current: boolean) =>
    `transition-colors ${current ? 'font-medium text-ink' : 'text-muted hover:text-ink'}`;

  const menu = (
    <ModerationMenu
      target={{ type: 'profile', id: profile.id }}
      profile={profile}
      initiallyBlocked={viewer.blocking}
      signedIn={viewer.signedIn}
      moderator={viewer.moderator}
    />
  );

  return (
    <aside className="px-6 pb-3 pt-6 md:sticky md:top-[50px] md:self-start md:py-8">
      {/* The "…" menu (report, block) sits beside the avatar, leaving the buttons below a row of
          their own. On a phone the name sits beside the avatar too, so the posts start sooner. */}
      <div className="flex items-start justify-between">
        <div className="flex min-w-0 items-center gap-4 md:block">
          <Avatar profile={profile} size={88} />
          <div className="min-w-0 md:mt-4">
            <h1 className="flex items-center gap-1.5 text-[22px] font-bold leading-tight">
              {profileName(profile)} <OfficialMark profile={profile} size={20} />
            </h1>
            {profile.displayName && <p className="text-muted">@{profile.handle}</p>}
          </div>
        </div>
        {!viewer.isOwner && menu}
      </div>

      {/* Your own blog: where you'd follow someone, a way to bring people you know. */}
      {viewer.isOwner && !profile.official && (
        <InviteButton className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-ink/70 px-3 py-2 text-sm font-medium transition hover:bg-ink hover:text-canvas" />
      )}
      {!viewer.isOwner &&
        (viewer.blocking ? (
          <p className="mt-4 text-sm text-muted">{t('blocked')}</p>
        ) : (
          <ProfileActions
            profileId={profile.id}
            handle={profile.handle}
            name={profileName(profile)}
            following={viewer.following}
            signedIn={viewer.signedIn}
            friend={viewer.friend}
            // Quire's own account is followed by everyone and is nobody's friend.
            canBefriend={viewer.signedIn && !profile.official}
          />
        ))}

      {profile.bio && <p className="mt-4 text-[15px] leading-relaxed">{profile.bio}</p>}
      {/* Where else to find the writer: the address says where it goes, so no logos (they'd
          mean asking each site for its icon whenever the blog is opened). */}
      {settings.links.length > 0 && (
        <ul className="mt-2 space-y-1">
          {settings.links.map((link) => (
            <li key={link}>
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
              >
                <Link2 size={14} aria-hidden className="shrink-0" />
                <span className="truncate">{shortAddress(link)}</span>
                <span className="sr-only">{t('newTab')}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {/* A div: the lists dialog lives inside, and a <p> can't hold it. */}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {viewer.isOwner || settings.showFollows ? (
          <FollowLists
            profileId={profile.id}
            handle={profile.handle}
            name={profileName(profile)}
            isOwner={viewer.isOwner}
            viewerId={viewer.id}
            counts={{ followers: stats.followers, following: stats.following }}
            initial={openList ?? null}
          />
        ) : (
          // The writer keeps their lists to themselves: how many, not who.
          <>
            <span>{t.rich('followers', { count: stats.followers, b: bold })}</span>
            <span>{t.rich('following', { count: stats.following, b: bold })}</span>
          </>
        )}
        <span>{t.rich('posts', { count: stats.posts, b: bold })}</span>
      </div>

      {/* On a phone, one line that wraps; beside the posts, a column. */}
      <nav
        className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm md:mt-7 md:flex-col md:flex-nowrap"
        aria-label={t('blogNav')}
      >
        <Link
          prefetch={false}
          href={blogPath(profile.handle)}
          className={itemClass(!active.section)}
        >
          {t('allPosts')}
        </Link>
        {settings.showSections &&
          blog.sections.map((section) => (
            <Link
              prefetch={false}
              key={section.id}
              href={sectionPath(profile.handle, section.slug)}
              className={`inline-flex items-center gap-1.5 ${itemClass(active.section === section.slug)}`}
            >
              {section.title}
              {/* Only the writer and their friends get this far; the lock says why. */}
              {section.audience === 'friends' && (
                <Lock size={12} aria-label={t('friendsSection')} className="shrink-0" />
              )}
            </Link>
          ))}
      </nav>
      <a
        href={`${blogPath(profile.handle)}/rss`}
        className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink md:mt-6"
      >
        <Rss size={13} aria-hidden /> {t('rss')}
      </a>
    </aside>
  );
}
