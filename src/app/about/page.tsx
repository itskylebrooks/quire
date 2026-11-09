import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { TwoSides } from '@features/about/two-sides';

// The principles, in the order the direction states them (docs/spec.md's opening): what Quire
// asks of you, then what it keeps from doing to you.
const PROMISES = ['name', 'friends', 'feeds', 'ads', 'location', 'videos', 'ai', 'yours'] as const;
const FEATURES = ['editor', 'reading', 'email', 'stats'] as const;
const MONEY = ['free', 'plus', 'equal'] as const;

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

/** A section: its title in the left column, what it says on the right (one column on phones).
 * Space alone separates them. */
function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 py-7 md:grid-cols-[220px_minmax(0,1fr)] md:gap-12 md:py-12">
      <h2 className="display-heading text-[28px] leading-tight">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

/**
 * What Quire is, for someone who hasn't signed up. The headline beside the two kinds of post (a
 * stack to fan open), then each part as a row: its title on the left, its words on the right, so
 * the page uses its width and the titles read as its contents.
 */
export default async function AboutPage() {
  const [t, tLegal] = await Promise.all([getTranslations('About'), getTranslations('Legal')]);
  return (
    <main className="mx-auto max-w-[1040px] px-6 pb-16 pt-12 md:pt-20">
      <div className="grid items-center gap-10 pb-6 md:pb-16 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:gap-12">
        <div>
          <h1 className="display-heading text-5xl leading-[1.06] lg:text-6xl">{t('title')}</h1>
          <p className="mt-6 max-w-[520px] text-lg text-muted">{t('lead')}</p>
          <p className="mt-8 text-center md:text-left">
            {/* Signed out, /write asks to sign in first and comes back here. */}
            <Link
              href="/write"
              className="inline-block rounded-lg bg-accent-fill px-6 py-3 font-medium text-on-accent"
            >
              {t('start')}
            </Link>
          </p>
        </div>
        <TwoSides />
      </div>

      <Row title={t('sides.title')}>
        <div className="space-y-4">
          <Point title={t('sides.everyone.title')} text={t('sides.everyone.text')} />
          <Point title={t('sides.friends.title')} text={t('sides.friends.text')} />
          <p className="font-medium">{t('sides.note')}</p>
        </div>
      </Row>

      <Row title={t('promises.title')}>
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {PROMISES.map((promise) => (
            <Point
              key={promise}
              title={t(`promises.${promise}.title`)}
              text={t(`promises.${promise}.text`)}
            />
          ))}
        </div>
      </Row>

      <Row title={t('features.title')}>
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <Point
              key={feature}
              title={t(`features.${feature}.title`)}
              text={t(`features.${feature}.text`)}
            />
          ))}
        </div>
      </Row>

      <Row title={t('money.title')}>
        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {MONEY.map((point) => (
            <Point key={point} title={t(`money.${point}.title`)} text={t(`money.${point}.text`)} />
          ))}
        </div>
      </Row>

      <Row title={t('who')}>
        <p className="leading-relaxed text-muted">{t('madeIn')}</p>
      </Row>

      <nav
        aria-label={tLegal('nav')}
        className="flex flex-wrap gap-x-6 gap-y-2 pt-8 text-sm text-muted"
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
        <Link href="/impressum" className="hover:text-ink">
          {tLegal('impressum')}
        </Link>
      </nav>
    </main>
  );
}
