'use server';

import { getTimeZone } from 'next-intl/server';
import { z } from 'zod';

import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';
import { fail } from '@i18n/fail';

import { getNotifications, getUnreadCount } from './queries';
import { type AppNotification, NOTIFICATION_TABS } from './types';

export async function loadNotifications(
  tab: unknown = 'all',
): Promise<ActionResult<{ notifications: AppNotification[] }>> {
  const parsed = z.enum(NOTIFICATION_TABS).safeParse(tab);
  if (!parsed.success) return await fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  return {
    ok: true,
    notifications: await getNotifications(supabase, parsed.data, 30, await getTimeZone()),
  };
}

export async function loadUnreadCount(): Promise<number> {
  const { supabase, userId } = await signedInClient();
  return userId ? getUnreadCount(supabase) : 0;
}

export async function markAllRead(): Promise<void> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return;
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null);
}
