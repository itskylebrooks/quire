'use client';

import { Bookmark, ChartColumn, Compass, FileText, User } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import type { Profile } from '@features/profiles/types';
import { blogPath, ownerListPath } from '@shared/lib/paths';
import { useFeature } from '@shared/ui/features';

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
  const active = pathname === href;
  return (
    <Link href={href} className={itemClass(active)} aria-current={active ? 'page' : undefined}>
      {icon}
      {children}
    </Link>
  );
}

/**
 * The signed-in left menu beside the home feed: what you use while reading. Settings and
 * moderation live in the account pop-up; home and notifications in the header. A Wallet entry
 * joins it when tips arrive.
 */
export function AppMenu({ profile }: { profile: Profile }) {
  const t = useTranslations('Shell');
  const tLegal = useTranslations('Legal');
  const explore = useFeature('explore');
  const stats = useFeature('stats');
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
        {stats && (
          <MenuLink href="/stats" icon={<ChartColumn size={20} aria-hidden />}>
            {t('stats')}
          </MenuLink>
        )}
      </nav>
      <nav className="flex flex-col gap-2 pl-2 text-sm text-muted" aria-label={t('aboutQuire')}>
        <Link href="/about" className="transition-colors hover:text-ink">
          {t('aboutQuire')}
        </Link>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <Link href="/terms" className="transition-colors hover:text-ink">
            {tLegal('terms')}
          </Link>
          <Link href="/privacy" className="transition-colors hover:text-ink">
            {tLegal('privacy')}
          </Link>
          <Link href="/rules" className="transition-colors hover:text-ink">
            {tLegal('rules')}
          </Link>
          <Link href="/impressum" className="transition-colors hover:text-ink">
            {tLegal('impressum')}
          </Link>
        </p>
      </nav>
    </div>
  );
}
