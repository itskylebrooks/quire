'use client';

import { useTranslations } from 'next-intl';

export function TryAgain() {
  const t = useTranslations('Offline');
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="mt-6 rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white"
    >
      {t('tryAgain')}
    </button>
  );
}
