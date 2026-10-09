import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { SearchButton } from '@features/search/search-button';
import { HeaderActions } from '@features/shell/header-actions';
import { countOpenReports, isModerator } from '@features/moderation/roles';
import { getViewer } from '@features/profiles/viewer';

export async function SiteHeader() {
  const [viewer, moderator, t] = await Promise.all([
    getViewer(),
    isModerator(),
    getTranslations('Shell'),
  ]);
  const openReports = moderator ? await countOpenReports() : 0;
  return (
    <header className="sticky top-0 z-[60] flex h-[50px] items-center justify-between border-b border-line bg-canvas px-5">
      <Link href="/" className="wordmark text-[24px] leading-none" aria-label={t('home')}>
        Quire
      </Link>
      {viewer ? (
        <HeaderActions profile={viewer} moderation={moderator ? { openReports } : null} />
      ) : (
        <nav className="flex items-center gap-2 text-sm" aria-label={t('mainNav')}>
          <SearchButton className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-line/60 hover:text-ink" />
          <Link
            href="/about"
            className="rounded-lg border border-line px-3 py-1.5 transition-colors hover:bg-line/60"
          >
            {t('about')}
          </Link>
          <Link
            href="/login"
            className="rounded-lg bg-ink px-3 py-1.5 text-canvas transition-opacity hover:opacity-85"
          >
            {t('join')}
          </Link>
        </nav>
      )}
    </header>
  );
}
