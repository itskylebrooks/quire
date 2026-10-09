import { redirect } from 'next/navigation';

import { getViewer } from '@features/profiles/viewer';

/**
 * Notifications live in the bell's panel; there is no page for them. This address stays for the
 * replies email, the app's home-screen shortcut and old links: it opens the panel on the home
 * page (see PanelFromAddress).
 */
export default async function NotificationsPage() {
  const viewer = await getViewer();
  redirect(viewer ? '/?panel=notifications' : '/login?next=/notifications');
}
