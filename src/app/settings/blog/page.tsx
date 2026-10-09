import { BlogSettings } from '@features/settings/sections';
import { settingsViewer } from '@features/settings/settings-page';

export default async function Page() {
  return <BlogSettings viewer={await settingsViewer('blog')} />;
}
