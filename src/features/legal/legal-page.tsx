import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { isLocale } from '@i18n/locales';

import { OPERATOR } from './operator';
import { type LegalLocale, type LegalPageKey, legalLocaleFor, legalText } from './texts';

/** A section of a legal page. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold">{title}</h2>
      <div className="mt-3 space-y-3 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  );
}

const GOVERNS: Record<LegalLocale, Record<LegalLocale, string>> = {
  en: {
    en: 'The English text is the binding one; the German version is a translation.',
    de: 'The German text is the binding one; this English version is a translation.',
  },
  de: {
    en: 'Verbindlich ist die englische Fassung; diese deutsche Fassung ist eine Übersetzung.',
    de: 'Verbindlich ist die deutsche Fassung; die englische Fassung ist eine Übersetzung.',
  },
};

/** Which language's text governs (OPERATOR.governingText), in the language of the page shown. */
export function Governs({ locale }: { locale: LegalLocale }) {
  return <>{GOVERNS[locale][OPERATOR.governingText]}</>;
}

const PAGES: ReadonlyArray<{ href: string; key: LegalPageKey }> = [
  { href: '/terms', key: 'terms' },
  { href: '/privacy', key: 'privacy' },
  { href: '/rules', key: 'rules' },
  { href: '/impressum', key: 'impressum' },
];

/**
 * Terms, Privacy, Content rules and the Impressum share this frame: a title, when it took effect
 * (the Impressum has no date), and links between them. The texts exist in English and German (features/legal/texts); other interface languages
 * get the English and a note saying so.
 */
export async function LegalPage({ page }: { page: LegalPageKey }) {
  const [t, locale] = await Promise.all([getTranslations('Legal'), getLocale()]);
  const textLocale = legalLocaleFor(isLocale(locale) ? locale : 'en');
  const Text = legalText(textLocale, page);
  const effective = new Date(OPERATOR.effective).toLocaleDateString(locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  return (
    <main className="mx-auto max-w-[680px] px-6 py-14 text-[16px] leading-relaxed">
      <nav aria-label={t('nav')} className="mb-8 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {PAGES.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.key === page ? 'page' : undefined}
            className={item.key === page ? 'font-medium' : 'text-muted hover:text-ink'}
          >
            {t(item.key)}
          </Link>
        ))}
      </nav>
      <h1 className="display-heading text-[40px] leading-tight">{t(page)}</h1>
      {page !== 'impressum' && (
        <p className="mt-2 text-sm text-muted">
          {t('effective')} {effective}
        </p>
      )}
      {textLocale !== locale && (
        <p className="mt-4 rounded-xl border border-line px-4 py-3 text-sm text-muted">
          {t('englishOnly')}
        </p>
      )}
      <div lang={textLocale}>
        <Text />
      </div>
    </main>
  );
}
