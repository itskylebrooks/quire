import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

const PROMISES = ['ads', 'videos', 'ai', 'feeds', 'yours'] as const;
const FEATURES = ['editor', 'reading', 'email', 'stats'] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('About');
  return { title: t('metaTitle') };
}

/** A lead-in in bold, then the rest of the sentence: how each point on this page reads. */
function Point({ title, text }: { title: string; text: string }) {
  return (
    <p className="leading-relaxed">
      <b className="font-semibold">{title}</b> <span className="text-muted">{text}</span>
    </p>
  );
}

/**
 * What Quire is, for someone who hasn't signed up: the two kinds of post, what it promises, what
 * it's made for, and who makes it. Then a way to start.
 */
export default async function AboutPage() {
  const [t, tLegal] = await Promise.all([getTranslations('About'), getTranslations('Legal')]);
  return (
    <main className="mx-auto max-w-[760px] px-6 py-20">
      <h1 className="display-heading text-center text-5xl leading-[1.08] sm:text-6xl">
        {t('title')}
      </h1>
      <p className="mx-auto mt-6 max-w-[560px] text-center text-lg text-muted">{t('lead')}</p>

      <section className="mt-20">
        <h2 className="display-heading text-center text-3xl">{t('sides.title')}</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {(['everyone', 'friends'] as const).map((side) => (
            <div key={side} className="rounded-2xl border border-line p-6">
              <h3 className="text-lg font-bold">{t(`sides.${side}.title`)}</h3>
              <p className="mt-2 leading-relaxed text-muted">{t(`sides.${side}.text`)}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center font-medium">{t('sides.note')}</p>
      </section>

      <section className="mx-auto mt-20 max-w-[600px]">
        <h2 className="display-heading text-center text-3xl">{t('promises.title')}</h2>
        <div className="mt-8 space-y-4">
          {PROMISES.map((promise) => (
            <Point
              key={promise}
              title={t(`promises.${promise}.title`)}
              text={t(`promises.${promise}.text`)}
            />
          ))}
        </div>
      </section>

      <section className="mt-20">
        <h2 className="display-heading text-center text-3xl">{t('features.title')}</h2>
        <div className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <Point
              key={feature}
              title={t(`features.${feature}.title`)}
              text={t(`features.${feature}.text`)}
            />
          ))}
        </div>
      </section>

      <p className="mx-auto mt-20 max-w-[480px] text-center text-muted">{t('madeIn')}</p>
      <p className="mt-8 text-center">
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
