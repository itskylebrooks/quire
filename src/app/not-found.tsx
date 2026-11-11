import Link from 'next/link';
import { useTranslations } from 'next-intl';

export default function NotFound() {
  const t = useTranslations('NotFound');
  return (
    <main className="mx-auto box-content flex min-h-[calc(100vh-50px)] max-w-narrow flex-col items-center justify-center px-4 text-center">
      <h1 className="display-heading text-[56px]">{t('title')}</h1>
      <p className="mt-5 text-lg text-muted">{t('text')}</p>
      <Link
        href="/"
        className="mt-8 rounded-lg bg-accent-fill px-5 py-2.5 font-medium text-on-accent transition-opacity hover:opacity-90"
      >
        {t('back')}
      </Link>
    </main>
  );
}
