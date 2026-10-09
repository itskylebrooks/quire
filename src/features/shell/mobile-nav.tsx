'use client';

import { Bookmark, Compass, House, User } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';

import type { Profile } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';

/**
 * On narrow screens the left menu is gone, so the places used most sit in a bar along the bottom:
 * Home, Explore, Read later, My blog (drafts are a tab of it; stats are in the account pop-up).
 * Not while writing (the editor's own controls need the space), nor while choosing a handle on
 * the welcome page: every one of its places leads back there until that's done.
 */
export function MobileNav({ profile }: { profile: Profile }) {
  const t = useTranslations('Shell');
  const pathname = usePathname();
  if (pathname.startsWith('/write') || pathname.startsWith('/welcome')) return null;
  const items = [
    { href: '/', icon: House, label: t('homeFeed') },
    { href: '/explore', icon: Compass, label: t('explore') },
    { href: '/saved', icon: Bookmark, label: t('saved') },
    { href: blogPath(profile.handle), icon: User, label: t('myBlog') },
  ];
  return (
    <nav
      aria-label={t('yourQuire')}
      className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur min-[1025px]:hidden"
    >
      {items.map(({ href, icon: Icon, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${active ? 'text-accent' : 'text-muted'}`}
          >
            <Icon size={20} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
