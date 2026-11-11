import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { HeaderActions } from '@features/shell/header-actions';
import { countOpenReports, isModerator } from '@features/moderation/roles';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { getViewer } from '@features/profiles/viewer';

export async function SiteHeader() {
  const [viewer, moderator, t] = await Promise.all([
    getViewer(),
    isModerator(),
    getTranslations('Shell'),
  ]);
  const openReports = moderator ? await countOpenReports() : 0;
  // Choosing a handle comes first, so there's nowhere else to go yet: the wordmark alone.
  if (viewer && isPlaceholderHandle(viewer.handle)) {
    return (
      <header className="site-header surface-bar sticky top-0 z-[60] h-[50px] border-b border-line">
        <div className="mx-auto flex h-full max-w-shell items-center px-5">
          <span className="wordmark text-[24px] leading-none">Quire</span>
        </div>
      </header>
    );
  }
  // The bar runs edge to edge; what's on it keeps to the middle on a wide screen (max-w-shell).
  return (
    <header className="site-header surface-bar sticky top-0 z-[60] h-[50px] border-b border-line">
      <div className="mx-auto flex h-full max-w-shell items-center justify-between px-5">
        <Link href="/" className="wordmark text-[24px] leading-none" aria-label={t('home')}>
          Quire
        </Link>
        {viewer ? (
          <HeaderActions profile={viewer} moderation={moderator ? { openReports } : null} />
        ) : (
          <nav className="flex items-center gap-2 text-sm" aria-label={t('mainNav')}>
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
      </div>
    </header>
  );
}
