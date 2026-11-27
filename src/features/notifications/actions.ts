'use server';

import { getTimeZone } from 'next-intl/server';
import { z } from 'zod';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { fail } from '@i18n/fail';

import { getUnreadConversations } from '@features/messages/queries';

import { getNotifications, getUnreadCount } from './queries';
import { type AppNotification, NOTIFICATION_TABS } from './types';

export async function loadNotifications(
  tab: unknown = 'all',
): Promise<ActionResult<{ notifications: AppNotification[] }>> {
  const parsed = z.enum(NOTIFICATION_TABS).safeParse(tab);
  if (!parsed.success) return await fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  return {
    ok: true,
    notifications: await getNotifications(supabase, parsed.data, 30, await getTimeZone()),
  };
}

/** The bell's number and how many conversations have new messages, in one trip. */
export async function loadUnreadCounts(): Promise<{ notifications: number; messages: number }> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return { notifications: 0, messages: 0 };
  const [notifications, messages] = await Promise.all([
    getUnreadCount(supabase),
    getUnreadConversations(supabase),
  ]);
  return { notifications, messages };
}

export async function markAllRead(): Promise<void> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return;
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null);
}
