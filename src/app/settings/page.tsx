import { getTranslations } from 'next-intl/server';

import { LegacyEmailAnchor } from '@features/settings/legacy-email-anchor';
import { AboutLinks } from '@features/shell/about-links';
import { SettingsNav } from '@features/settings/settings-nav';
import { settingsViewer } from '@features/settings/settings-page';
import { ProfileSettings } from '@features/settings/sections';

/** Phones: the list of sections. Wide screens: the menu beside, Profile open. */
export default async function SettingsPage() {
  const [viewer, t] = await Promise.all([settingsViewer(null), getTranslations('Settings')]);
  return (
    <>
      <LegacyEmailAnchor />
      <div className="md:hidden">
        <h1 className="display-heading mb-6 text-[40px]">{t('title')}</h1>
        <SettingsNav variant="list" />
        {/* Right under the list. The room below lets them scroll clear of the bottom bar on a
            short screen, where they'd otherwise end up behind it. */}
        <AboutLinks centered className="mb-12 mt-6" />
      </div>
      <div className="hidden md:block">
        <ProfileSettings viewer={viewer} />
      </div>
    </>
  );
}
