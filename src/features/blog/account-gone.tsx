import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

/** What an address shows while a deleted account's handles rest: a plain word, not a 404. */
export async function AccountGone() {
  const t = await getTranslations('Blog');
  return (
    <main className="mx-auto flex min-h-[calc(100vh-50px)] max-w-[560px] flex-col items-center justify-center px-4 text-center">
      <p className="text-lg text-muted">{t('accountGone')}</p>
      <Link
        href="/"
        className="mt-8 rounded-lg bg-accent-fill px-5 py-2.5 font-medium text-on-accent transition-opacity hover:opacity-90"
      >
        {t('accountGoneBack')}
      </Link>
    </main>
  );
}
