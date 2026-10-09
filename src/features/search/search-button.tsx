'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useShell } from '@features/shell/shell-context';

/** Opens the search popup. Renders as an icon, or with children as a menu entry. */
export function SearchButton({ className, children }: { className: string; children?: ReactNode }) {
  const t = useTranslations('Shell');
  const { openSearch } = useShell();
  return (
    <button
      type="button"
      onClick={openSearch}
      aria-label={children ? undefined : t('search')}
      title={t('searchShortcut')}
      className={className}
    >
      <Search size={children ? 20 : 19} aria-hidden={!!children || undefined} />
      {children}
    </button>
  );
}
