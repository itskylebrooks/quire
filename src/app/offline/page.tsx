import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { TryAgain } from '@features/pwa/try-again';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Offline');
  return { title: t('metaTitle'), robots: { index: false } };
}

/** Shown by the service worker when a page can't load because there's no connection. */
export default async function OfflinePage() {
  const t = await getTranslations('Offline');
  return (
    <main className="flex min-h-[calc(100vh-50px)] flex-col items-center justify-center px-4 text-center">
      <h1 className="display-heading text-[32px]">{t('title')}</h1>
      <p className="mt-2 max-w-narrow text-muted">{t('text')}</p>
      <TryAgain />
    </main>
  );
}
