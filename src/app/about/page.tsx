import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

const FEATURES = ['editor', 'blog', 'reading', 'readers', 'email', 'stats'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('About');
  return { title: t('metaTitle') };
}

export default async function AboutPage() {
  const [t, tLegal] = await Promise.all([getTranslations('About'), getTranslations('Legal')]);
  return (
    <main className="mx-auto max-w-[860px] px-4 py-20">
      <h1 className="display-heading text-center text-6xl leading-[1.05]">{t('title')}</h1>
      <p className="mx-auto mt-6 max-w-[560px] text-center text-lg text-muted">{t('lead')}</p>
      <div className="mt-16 grid gap-10 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <section key={feature}>
            <h2 className="text-xl font-bold">{t(`features.${feature}.title`)}</h2>
            <p className="mt-2 text-muted">{t(`features.${feature}.text`)}</p>
          </section>
        ))}
      </div>
      <p className="mt-16 text-center">
        {/* Signed out, /write asks to sign in first and comes back here. */}
        <Link href="/write" className="rounded-lg bg-accent px-6 py-3 font-medium text-white">
          {t('start')}
        </Link>
      </p>
      <nav
        aria-label={tLegal('nav')}
        className="mt-20 flex justify-center gap-6 text-sm text-muted"
      >
        <Link href="/terms" className="hover:text-ink">
          {tLegal('terms')}
        </Link>
        <Link href="/privacy" className="hover:text-ink">
          {tLegal('privacy')}
        </Link>
        <Link href="/rules" className="hover:text-ink">
          {tLegal('rules')}
        </Link>
      </nav>
    </main>
  );
}
