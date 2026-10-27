import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { SettingsNav } from '@features/settings/settings-nav';
import { AboutLinks } from '@features/shell/about-links';
import { Steady } from '@shared/ui/view-transition';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Settings');
  return { title: t('title'), robots: { index: false } };
}

/** Sections on the left on wide screens; phones get the list on /settings instead. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('Settings');
  return (
    <div className="mx-auto max-w-[880px] px-4 pb-12 pt-6 md:grid md:py-12 md:grid-cols-[200px_minmax(0,1fr)] md:gap-12">
      <aside className="hidden md:block">
        <Steady name="settings-menu">
          <div className="sticky top-[74px]">
            <p className="mb-3 px-2 text-sm font-medium text-muted">{t('title')}</p>
            <SettingsNav />
            <AboutLinks className="mt-10 px-2" />
          </div>
        </Steady>
      </aside>
      <main className="min-w-0 max-w-[640px]">{children}</main>
    </div>
  );
}
