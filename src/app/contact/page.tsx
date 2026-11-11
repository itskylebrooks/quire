import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { ContactForm } from '@features/legal/contact-form';
import { OPERATOR } from '@features/legal/operator';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Contact'))('title') };
}

/**
 * The second way to reach the operator besides the Impressum's email (§ 5 DDG asks for one that
 * lets people get in touch quickly). The message goes to that same mailbox.
 */
export default async function ContactPage() {
  const t = await getTranslations('Contact');
  return (
    <main className="mx-auto max-w-column px-4 pb-16 pt-8 text-[16px] leading-relaxed sm:pt-12">
      <h1 className="display-heading text-[40px] leading-tight">{t('title')}</h1>
      <p className="mt-3 text-muted">
        {t.rich('lead', {
          email: OPERATOR.email ?? '',
          mail: (chunks) =>
            OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{chunks}</a> : <>{chunks}</>,
          privacy: (chunks) => <Link href="/privacy">{chunks}</Link>,
        })}
      </p>
      <div className="mt-8">
        <ContactForm email={OPERATOR.email ?? ''} />
      </div>
    </main>
  );
}
