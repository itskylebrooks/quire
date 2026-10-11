import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { LEGAL_DRAFT, OPERATOR } from './operator';

/** A blank in the operator's details, shown so it can't be missed. */
export function Blank({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded bg-amber-200/60 px-1 text-ink dark:bg-amber-400/25">[{children}]</mark>
  );
}

/** An operator detail, or a visible blank while it's missing. */
export function Fill({ value, missing }: { value: string | null; missing: string }) {
  return value ? <>{value}</> : <Blank>{missing}</Blank>;
}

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

const PAGES = [
  { href: '/terms', key: 'terms' },
  { href: '/privacy', key: 'privacy' },
  { href: '/rules', key: 'rules' },
  { href: '/impressum', key: 'impressum' },
] as const;

/**
 * Terms, Privacy, Content rules and the Impressum share this frame: a title, when it took effect
 * (the Impressum has no date), a draft notice while the texts await review, and links between
 * them. The texts are in English; other interfaces say so.
 */
export async function LegalPage({
  page,
  children,
}: {
  page: (typeof PAGES)[number]['key'];
  children: ReactNode;
}) {
  const [t, locale] = await Promise.all([getTranslations('Legal'), getLocale()]);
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
          {t('effective')} <Fill value={OPERATOR.effective} missing="date it takes effect" />
        </p>
      )}
      {LEGAL_DRAFT && (
        <p role="note" className="mt-6 rounded-xl border border-amber-500/50 px-4 py-3 text-sm">
          {t('draft')}
        </p>
      )}
      {!locale.startsWith('en') && (
        <p className="mt-4 rounded-xl border border-line px-4 py-3 text-sm text-muted">
          {t('englishOnly')}
        </p>
      )}
      <div lang="en">{children}</div>
    </main>
  );
}
