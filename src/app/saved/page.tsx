import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { PagedPostList } from '@features/feed/paged-post-list';
import { getViewer } from '@features/profiles/viewer';
import { loadSavedPage } from '@features/saved/actions';
import { getSavedPage } from '@features/saved/queries';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Saved');
  return { title: t('title'), robots: { index: false } };
}

/** The reading list. Private: nobody else, writers included, sees what you saved. */
export default async function SavedPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/saved');
  const [page, t] = await Promise.all([
    getSavedPage(await createSupabaseServerClient()),
    getTranslations('Saved'),
  ]);
  return (
    <main className="mx-auto min-h-[calc(100vh-50px)] max-w-feed border-line pb-24 pt-12 min-[721px]:border-x">
      <div className="px-6">
        <h1 className="display-heading text-[40px]">{t('title')}</h1>
        <p className="mt-2 text-muted">{t('intro')}</p>
      </div>
      <div className="mt-6 border-t border-line">
        <PagedPostList
          initial={page.items}
          initialCursor={page.nextCursor}
          loadMore={loadSavedPage}
          empty={t('empty')}
        />
      </div>
    </main>
  );
}
