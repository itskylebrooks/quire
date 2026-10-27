'use client';

import { useTranslations } from 'next-intl';
import { startTransition, useEffect, useId, useState } from 'react';

import { useShell } from '@features/shell/shell-context';
import { HeaderPanel } from '@shared/ui/header-panel';

import { loadNotifications, markAllRead } from './actions';
import { NotificationItem, NotificationTabs, NotificationsEmpty } from './notification-item';
import type { AppNotification, NotificationTab } from './types';

/**
 * The bell's panel, the one place for notifications (kept for 30 days). Opening it loads the
 * latest and marks them read.
 */
export function NotificationsPanel() {
  const t = useTranslations('Notifications');
  const loadFailed = useTranslations('Errors')('tryAgain');
  const { panel, closePanel, setUnread } = useShell();
  const open = panel === 'notifications';
  const titleId = useId();
  const [tab, setTab] = useState<NotificationTab>('all');
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let canceled = false;
    loadNotifications(tab).then(
      (result) => {
        if (canceled) return;
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setError(null);
        setItems(result.notifications);
        // Unread markers stay visible for this look; the count resets now.
        if (result.notifications.some((n) => n.unread)) {
          setUnread(0);
          markAllRead().catch(() => undefined);
        }
      },
      // Offline, or the server is having a moment: say so rather than wait for ever.
      () => !canceled && setError(loadFailed),
    );
    return () => {
      canceled = true;
    };
  }, [open, tab, setUnread, loadFailed]);

  // In a transition, so the tab's underline slides across.
  const select = (next: NotificationTab) => {
    if (next === tab) return;
    startTransition(() => {
      setItems(null);
      setTab(next);
    });
  };

  return (
    <HeaderPanel open={open} onClose={closePanel} labelledBy={titleId} width={380} solid>
      {/* The tabs say what this is; the title is for screen readers. */}
      <h2 id={titleId} className="sr-only">
        {t('title')}
      </h2>
      {/* The tabs stay put while the list scrolls under them. */}
      <div className="sticky top-0 z-10 border-b border-line bg-canvas px-5 pt-4">
        <NotificationTabs bar="notifications-panel" current={tab} onSelect={select} />
      </div>
      <div className="p-2">
        {error ? (
          <p className="px-4 py-8 text-center text-sm text-danger error-mark">{error}</p>
        ) : items === null ? (
          <p className="px-4 py-8 text-center text-sm text-muted">{t('loading')}</p>
        ) : items.length === 0 ? (
          <NotificationsEmpty tab={tab} />
        ) : (
          <div key={tab} className="motion-appear">
            {items.map((item) => (
              <NotificationItem key={item.id} notification={item} onNavigate={closePanel} />
            ))}
          </div>
        )}
      </div>
    </HeaderPanel>
  );
}
