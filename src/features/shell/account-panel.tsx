'use client';

import { Bookmark, LogOut, Settings, Shield } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId } from 'react';

import { isPlaceholderHandle } from '@features/profiles/handle';
import { profileName, type Profile } from '@features/profiles/types';
import { signOut } from '@features/auth/actions';
import { blogPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { HeaderPanel } from '@shared/ui/header-panel';

import { useShell } from './shell-context';

export function AccountPanel({
  profile,
  moderation,
}: {
  profile: Profile;
  moderation: { openReports: number } | null;
}) {
  const t = useTranslations('Shell');
  const router = useRouter();
  const { panel, closePanel } = useShell();
  const titleId = useId();
  const item = 'flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-line/50';

  return (
    <HeaderPanel open={panel === 'account'} onClose={closePanel} labelledBy={titleId} width={320}>
      {/* The person: a link to their blog, which is where their posts, drafts and lists live. */}
      <Link
        href={blogPath(profile.handle)}
        onClick={closePanel}
        className="flex items-center gap-3 border-b border-line px-5 py-4 transition-colors hover:bg-line/40"
      >
        <Avatar profile={profile} size={40} />
        <span className="min-w-0">
          <span id={titleId} className="block truncate font-semibold">
            {profileName(profile)}
          </span>
          <span className="block truncate text-sm text-muted">@{profile.handle}</span>
        </span>
      </Link>
      {isPlaceholderHandle(profile.handle) && (
        <Link
          href="/welcome"
          onClick={closePanel}
          className="mx-2 mt-2 block rounded-xl bg-accent/10 px-3 py-2.5 text-[15px] text-accent hover:bg-accent/15"
        >
          {t('chooseHandle')}
        </Link>
      )}
      <nav className="p-2 text-[15px]" aria-label={t('accountNav')}>
        {/* Wide screens have Saved in the home page's side menu; phones get it here. */}
        <Link href="/saved" className={`${item} min-[1025px]:hidden`} onClick={closePanel}>
          <Bookmark size={18} aria-hidden /> {t('saved')}
        </Link>
        <Link href="/settings" className={item} onClick={closePanel}>
          <Settings size={18} aria-hidden /> {t('settings')}
        </Link>
        {moderation && (
          <Link href="/moderation" className={item} onClick={closePanel}>
            <Shield size={18} aria-hidden /> {t('moderation')}
            {moderation.openReports > 0 && (
              <span className="ml-auto rounded-full bg-red-500 px-2 text-xs font-semibold leading-5 text-white">
                {moderation.openReports}
              </span>
            )}
          </Link>
        )}
        <button
          type="button"
          className={`${item} w-full text-left`}
          onClick={async () => {
            closePanel();
            await signOut();
            router.replace('/');
            router.refresh();
          }}
        >
          <LogOut size={18} aria-hidden /> {t('signOut')}
        </button>
      </nav>
    </HeaderPanel>
  );
}
