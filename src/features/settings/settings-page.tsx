import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { getViewer } from '@features/profiles/viewer';

import type { SettingsSection } from './settings-nav';

/** The signed-in person, or off to sign in and back to this section. */
export async function settingsViewer(section: SettingsSection | null) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=/settings${section ? `/${section}` : ''}`);
  return viewer;
}

/** One settings section: its title (with a way back to the list on phones) and its parts. */
export async function SettingsPage({
  section,
  children,
}: {
  section: SettingsSection;
  children: ReactNode;
}) {
  const t = await getTranslations('Settings');
  return (
    <div className="space-y-12">
      <div>
        <Link
          href="/settings"
          className="-ml-1 mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink md:hidden"
        >
          <ChevronLeft size={16} aria-hidden /> {t('title')}
        </Link>
        <h1 className="display-heading text-[40px]">{t(`nav.${section}`)}</h1>
      </div>
      {children}
    </div>
  );
}

/** Settings that sit together, one row each, in one bordered card. */
export function SettingsCard({ children }: { children: ReactNode }) {
  // No frame: each option and its switch sit straight under the part's heading, a hairline
  // between rows leading the eye from the words to the switch.
  return <div className="divide-y divide-line">{children}</div>;
}

export function SettingsPart({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}
