import { NotificationSettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  return <NotificationSettings viewer={await settingsViewer('notifications')} />;
}
