import { AccountSettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  return <AccountSettings viewer={await settingsViewer('account')} />;
}
