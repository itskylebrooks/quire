import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { ImportWizard } from '@features/import/import-wizard';
import { getViewer } from '@features/profiles/viewer';
import { ownerListPath } from '@shared/lib/paths';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Import');
  return { title: t('title'), robots: { index: false } };
}

/** Bringing posts over from Substack, Medium, Telegraph or Teletype, step by step. */
export default async function ImportPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/import');
  const t = await getTranslations('Import');
  return (
    <main className="mx-auto max-w-[600px] px-4 pb-24 pt-12">
      <h1 className="display-heading text-[40px]">{t('title')}</h1>
      <p className="mt-2 text-muted">{t('intro')}</p>
      <div className="mt-8">
        <ImportWizard draftsHref={ownerListPath(viewer.handle, 'drafts')} />
      </div>
    </main>
  );
}
