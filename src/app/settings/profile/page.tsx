import { ProfileSettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  return <ProfileSettings viewer={await settingsViewer('profile')} />;
}
