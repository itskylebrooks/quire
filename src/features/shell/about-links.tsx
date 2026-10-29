'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

const link = 'transition-colors hover:text-ink';

/**
 * About Quire and the legal pages, small and quiet: under the home page's side menu on wide
 * screens, and under the sections of Settings (centered on a phone), so a signed-in reader is
 * never more than two taps from the Impressum: account pop-up, Settings, Impressum. (Signed out,
 * the header's About leads to them.) They don't preload their pages: they're on every page, and
 * five preloads on every arrival are five server renders for pages read once.
 */
export function AboutLinks({
  className = '',
  centered = false,
  onNavigate,
}: {
  className?: string;
  centered?: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('Shell');
  const tLegal = useTranslations('Legal');
  return (
    <nav
      className={`flex flex-col gap-2 text-sm text-muted ${centered ? 'items-center text-center' : ''} ${className}`}
      aria-label={t('aboutQuire')}
    >
      <Link prefetch={false} href="/about" className={link} onClick={onNavigate}>
        {t('aboutQuire')}
      </Link>
      <p className={`flex flex-wrap gap-x-3 gap-y-1 text-xs ${centered ? 'justify-center' : ''}`}>
        <Link prefetch={false} href="/terms" className={link} onClick={onNavigate}>
          {tLegal('terms')}
        </Link>
        <Link prefetch={false} href="/privacy" className={link} onClick={onNavigate}>
          {/* In full: on Settings it sits under the Privacy settings. */}
          {tLegal('privacyPolicy')}
        </Link>
        <Link prefetch={false} href="/rules" className={link} onClick={onNavigate}>
          {tLegal('rules')}
        </Link>
        <Link prefetch={false} href="/impressum" className={link} onClick={onNavigate}>
          {tLegal('impressum')}
        </Link>
        <Link prefetch={false} href="/contact" className={link} onClick={onNavigate}>
          {tLegal('contact')}
        </Link>
      </p>
    </nav>
  );
}
