import { MessagesSquare } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { viewerConversations } from '@features/messages/viewer-conversations';
import { getViewer } from '@features/profiles/viewer';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Messages');
  return { title: t('title'), robots: { index: false } };
}

/**
 * Your conversations. Private: messages are between friends, and only the two of them see one.
 * The list is the layout's; this is the pane beside it on wide screens before one is chosen
 * (and nothing on a phone, where the list is the page).
 */
export default async function MessagesPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/messages');
  const [items, t] = await Promise.all([
    viewerConversations(viewer.id),
    getTranslations('Messages'),
  ]);
  return (
    <main className="hidden min-h-[calc(100dvh-50px)] flex-col items-center justify-center px-6 pb-12 text-center min-[1025px]:flex">
      <MessagesSquare size={40} strokeWidth={1.5} aria-hidden className="text-muted" />
      {/* With nothing to choose, the list already says how to start one. */}
      {items.length > 0 && <h2 className="mt-4 font-semibold">{t('choose')}</h2>}
      <p className="mt-2 max-w-[320px] text-sm text-muted">{t('intro')}</p>
    </main>
  );
}
