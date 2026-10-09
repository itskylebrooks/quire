import { BadgeCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { Profile } from './types';

/**
 * Beside the name of Quire's own account, so nobody can pass for it: the handles that could are
 * reserved, and only this account carries the mark.
 */
export function OfficialMark({
  profile,
  size = 16,
  className = '',
}: {
  profile: Profile;
  size?: number;
  className?: string;
}) {
  const t = useTranslations('Shell');
  if (!profile.official) return null;
  return (
    <BadgeCheck
      size={size}
      role="img"
      aria-label={t('official')}
      className={`inline-block shrink-0 align-[-0.15em] text-accent ${className}`}
    >
      <title>{t('official')}</title>
    </BadgeCheck>
  );
}
