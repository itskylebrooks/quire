'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

const link = 'transition-colors hover:text-ink';

/**
 * About Quire and the four legal pages, small and quiet: under the home page's side menu on wide
 * screens, and at the foot of the account panel everywhere else, so a signed-in reader can always
 * reach the Impressum (centered there, a small footer under the menu). (Signed out, the header's
 * About leads to them.)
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
      <Link href="/about" className={link} onClick={onNavigate}>
        {t('aboutQuire')}
      </Link>
      <p className={`flex flex-wrap gap-x-3 gap-y-1 text-xs ${centered ? 'justify-center' : ''}`}>
        <Link href="/terms" className={link} onClick={onNavigate}>
          {tLegal('terms')}
        </Link>
        <Link href="/privacy" className={link} onClick={onNavigate}>
          {tLegal('privacy')}
        </Link>
        <Link href="/rules" className={link} onClick={onNavigate}>
          {tLegal('rules')}
        </Link>
        <Link href="/impressum" className={link} onClick={onNavigate}>
          {tLegal('impressum')}
        </Link>
        <Link href="/contact" className={link} onClick={onNavigate}>
          {tLegal('contact')}
        </Link>
      </p>
    </nav>
  );
}
