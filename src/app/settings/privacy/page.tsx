import { PrivacySettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  return <PrivacySettings viewer={await settingsViewer('privacy')} />;
}
