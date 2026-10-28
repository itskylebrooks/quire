import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { ConversationList } from '@features/messages/conversation-list';
import { getConversations } from '@features/messages/queries';
import { Refresher } from '@features/messages/refresher';
import { getViewer } from '@features/profiles/viewer';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Messages');
  return { title: t('title'), robots: { index: false } };
}

/** Your conversations. Private: messages are between friends, and only the two of them see one. */
export default async function MessagesPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/messages');
  const [items, t] = await Promise.all([
    getConversations(await createSupabaseServerClient(), viewer.id),
    getTranslations('Messages'),
  ]);
  return (
    <main className="mx-auto max-w-[600px] pb-24 pt-12">
      <Refresher />
      <div className="px-6">
        <h1 className="display-heading text-[40px]">{t('title')}</h1>
        <p className="mt-2 text-muted">{t('intro')}</p>
      </div>
      <div className="mt-6 border-t border-line">
        {items.length === 0 ? (
          <p className="px-6 py-12 text-center text-muted">{t('empty')}</p>
        ) : (
          <ConversationList items={items} />
        )}
      </div>
    </main>
  );
}
