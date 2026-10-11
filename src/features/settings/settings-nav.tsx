'use client';

import { Bell, ChevronRight, Lock, Newspaper, Palette, User, UserCog } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';

import { InstallEntry } from '@features/pwa/install';
import { TabIndicator } from '@shared/ui/view-transition';

export const SETTINGS_SECTIONS = [
  { slug: 'profile', icon: User },
  { slug: 'blog', icon: Newspaper },
  { slug: 'notifications', icon: Bell },
  { slug: 'privacy', icon: Lock },
  { slug: 'appearance', icon: Palette },
  { slug: 'account', icon: UserCog },
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['slug'];

/**
 * The list of settings sections: a side menu on wide screens, the whole page on phones
 * (`variant="list"`), where each section then opens on its own.
 */
export function SettingsNav({ variant = 'menu' }: { variant?: 'menu' | 'list' }) {
  const t = useTranslations('Settings');
  const pathname = usePathname();
  // Wide screens show Profile on /settings itself.
  const current = pathname === '/settings' ? '/settings/profile' : pathname;
  return (
    <nav aria-label={t('navLabel')}>
      <ul
        className={variant === 'list' ? 'divide-y divide-line border-y border-line' : 'space-y-1'}
      >
        {SETTINGS_SECTIONS.map(({ slug, icon: Icon }) => {
          const href = `/settings/${slug}`;
          const active = variant === 'menu' && current === href;
          return (
            <li key={slug}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={
                  variant === 'list'
                    ? 'flex items-center gap-3 px-1 py-4 text-[17px]'
                    : `relative isolate flex items-center gap-3 rounded-lg px-2 py-1.5 text-[15px] transition-colors ${
                        active ? 'text-accent' : 'hover:bg-line/50'
                      }`
                }
              >
                {active && <TabIndicator bar="settings" shape="pill" />}
                <Icon size={18} aria-hidden className="shrink-0" />
                <span className="flex-1">{t(`nav.${slug}`)}</span>
                {variant === 'list' && (
                  <ChevronRight size={18} aria-hidden className="text-muted" />
                )}
              </Link>
            </li>
          );
        })}
        {/* Not a page: it installs Quire, or shows how. Only where it can. */}
        <InstallEntry
          className={
            variant === 'list'
              ? 'flex w-full items-center gap-3 px-1 py-4 text-[17px]'
              : 'flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-[15px] transition-colors hover:bg-line/50'
          }
          iconClass="shrink-0"
        />
      </ul>
    </nav>
  );
}
