'use client';

import { Bell, PenLine } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';

import { NewPhotoPostButton } from '@features/editor/new-photo-post-button';
import { NotificationsPanel } from '@features/notifications/notifications-panel';
import { profileName, type Profile } from '@features/profiles/types';
import { Avatar } from '@features/profiles/avatar';
import { SearchButton } from '@features/search/search-button';

import { AccountPanel } from './account-panel';
import { useShell } from './shell-context';

const iconButton =
  'relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-line/60 hover:text-ink';

/** Signed-in header controls: new post and new photo post (two doors, so the type of post is
 * clear from the start), search, notifications and the account panel. Home is the wordmark. */
export function HeaderActions({
  profile,
  moderation,
}: {
  profile: Profile;
  /** Set for moderators. */
  moderation: { openReports: number } | null;
}) {
  const t = useTranslations('Shell');
  const { panel, togglePanel, unread } = useShell();
  // On the home page from 1025px up, the left menu has Search; elsewhere the header does.
  const onHome = usePathname() === '/';

  return (
    <>
      <nav className="flex items-center gap-1 text-sm" aria-label={t('mainNav')}>
        <Link href="/write" aria-label={t('newPost')} title={t('newPost')} className={iconButton}>
          <PenLine size={19} />
        </Link>
        <NewPhotoPostButton label={t('newPhotoPost')} className={iconButton} />
        <SearchButton className={`${iconButton} ${onHome ? 'min-[1025px]:hidden' : ''}`} />
        <button
          type="button"
          onClick={() => togglePanel('notifications')}
          aria-expanded={panel === 'notifications'}
          aria-label={unread > 0 ? t('notificationsUnread', { count: unread }) : t('notifications')}
          title={t('notifications')}
          className={`${iconButton} ${panel === 'notifications' ? 'bg-line/60 text-ink' : ''}`}
        >
          <Bell size={19} />
          <span
            aria-hidden
            data-on={unread > 0}
            className="unread-dot absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-red-500"
          />
        </button>
        <button
          type="button"
          onClick={() => togglePanel('account')}
          aria-expanded={panel === 'account'}
          aria-label={t('account', { name: profileName(profile) })}
          className={`ml-1 flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-line/60 ${panel === 'account' ? 'bg-line/60' : ''}`}
        >
          <Avatar profile={profile} size={26} />
          <span className="hidden sm:inline">@{profile.handle}</span>
        </button>
      </nav>
      <NotificationsPanel />
      <AccountPanel profile={profile} moderation={moderation} />
    </>
  );
}
