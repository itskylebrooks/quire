'use client';

import { Bookmark, ChartColumn, Compass, FileText, MessageCircle, User } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import type { Profile } from '@features/profiles/types';
import { blogPath, ownerListPath } from '@shared/lib/paths';
import { useFeature } from '@shared/ui/features';

import { AboutLinks } from './about-links';
import { useShell } from './shell-context';

const itemClass = (active: boolean) =>
  `flex items-center gap-3 rounded-lg py-1.5 pl-2 pr-3 text-[17px] transition-colors ${
    active ? 'text-accent' : 'hover:bg-line/50'
  }`;

function MenuLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const active = pathname === href || (href === '/messages' && pathname.startsWith('/messages/'));
  return (
    <Link
      href={href}
      // Loaded in full ahead of a click, as the bottom bar's are (mobile-nav.tsx).
      prefetch
      className={itemClass(active)}
      aria-current={active ? 'page' : undefined}
    >
      {icon}
      {children}
    </Link>
  );
}

/** The mark for something new, by an icon (the bell's, in header-actions.tsx). */
export function UnreadDot({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      data-on={on}
      className="unread-dot absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-accent"
    />
  );
}

/**
 * The signed-in left menu beside the home feed: what you use while reading. Settings and
 * moderation live in the account pop-up; home and notifications in the header. A Wallet entry
 * joins it when tips arrive.
 */
export function AppMenu({ profile }: { profile: Profile }) {
  const t = useTranslations('Shell');
  const explore = useFeature('explore');
  const stats = useFeature('stats');
  const { unreadMessages } = useShell();
  return (
    <div className="flex h-full flex-col justify-between py-8 pr-6">
      <nav className="flex flex-col gap-1" aria-label={t('yourQuire')}>
        {explore && (
          <MenuLink href="/explore" icon={<Compass size={20} aria-hidden />}>
            {t('explore')}
          </MenuLink>
        )}
        <MenuLink href={blogPath(profile.handle)} icon={<User size={20} aria-hidden />}>
          {t('myBlog')}
        </MenuLink>
        <MenuLink
          href={ownerListPath(profile.handle, 'drafts')}
          icon={<FileText size={20} aria-hidden />}
        >
          {t('drafts')}
        </MenuLink>
        <MenuLink href="/saved" icon={<Bookmark size={20} aria-hidden />}>
          {t('saved')}
        </MenuLink>
        <MenuLink
          href="/messages"
          icon={
            <span className="relative">
              <MessageCircle size={20} aria-hidden />
              <UnreadDot on={unreadMessages > 0} />
            </span>
          }
        >
          {t('messages')}
          {unreadMessages > 0 && <span className="sr-only">{t('messagesUnread')}</span>}
        </MenuLink>
        {stats && (
          <MenuLink href="/stats" icon={<ChartColumn size={20} aria-hidden />}>
            {t('stats')}
          </MenuLink>
        )}
      </nav>
      <AboutLinks className="pl-2" />
    </div>
  );
}
