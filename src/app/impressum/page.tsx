import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { LegalPage } from '@features/legal/legal-page';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('Legal'))('impressum') };
}

/** The text lives in features/legal/texts, in English and German. */
export default function Page() {
  return <LegalPage page="impressum" />;
}
