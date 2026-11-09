import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { ConversationList } from '@features/messages/conversation-list';
import { MessagesSplit } from '@features/messages/split';
import { viewerConversations } from '@features/messages/viewer-conversations';
import { getViewer } from '@features/profiles/viewer';

/** The conversations beside the open one on wide screens; on phones, on /messages alone. */
export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  // Signed out: the pages send them to sign in.
  if (!viewer) return children;
  const [items, t] = await Promise.all([
    viewerConversations(viewer.id),
    getTranslations('Messages'),
  ]);
  return (
    <MessagesSplit
      list={
        <div className="mx-auto max-w-[600px] pb-24 pt-5 min-[1025px]:pb-6 min-[1025px]:pt-0">
          {/* Wide, a bar as tall as the open conversation's, so their hairlines run as one. */}
          <div className="px-6 min-[1025px]:sticky min-[1025px]:top-0 min-[1025px]:z-10 min-[1025px]:flex min-[1025px]:h-12 min-[1025px]:items-center min-[1025px]:border-b min-[1025px]:border-line min-[1025px]:bg-canvas">
            <h1 className="display-heading text-[40px] min-[1025px]:text-[24px]">{t('title')}</h1>
            {/* Wide, it's under the placeholder instead. */}
            <p className="mt-4 text-muted min-[1025px]:hidden">{t('intro')}</p>
          </div>
          <div className="mt-4 border-t border-line min-[1025px]:mt-0 min-[1025px]:border-t-0">
            {items.length === 0 ? (
              <p className="px-6 py-12 text-center text-muted">{t('empty')}</p>
            ) : (
              <ConversationList items={items} />
            )}
          </div>
        </div>
      }
    >
      {children}
    </MessagesSplit>
  );
}
