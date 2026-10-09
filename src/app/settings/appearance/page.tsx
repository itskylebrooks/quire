import { AppearanceSettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  await settingsViewer('appearance');
  return <AppearanceSettings />;
}
