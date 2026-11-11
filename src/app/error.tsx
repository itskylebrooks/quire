'use client';

import { useTranslations } from 'next-intl';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('ErrorPage');
  return (
    <main className="mx-auto box-content flex min-h-[calc(100vh-50px)] max-w-narrow flex-col items-center justify-center px-4 text-center">
      <h1 className="display-heading text-[48px]">{t('title')}</h1>
      <p className="mt-5 text-lg text-muted">{t('text')}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-lg bg-accent-fill px-5 py-2.5 font-medium text-on-accent transition-opacity hover:opacity-90"
      >
        {t('tryAgain')}
      </button>
    </main>
  );
}
