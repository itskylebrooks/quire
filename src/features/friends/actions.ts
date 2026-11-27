'use server';

import { z } from 'zod';

import { fail, failDb } from '@i18n/fail';
import { pushSoon } from '@features/push/soon';
import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

import type { FriendState } from './queries';

const Uuid = z.string().uuid();

/**
 * Friends are mutual: "Add to friends" asks (and follows); the other person accepts or declines.
 * The database does the work (send_friend_request, accept_friend_request) and keeps friendship
 * two-way; here each step just says what it comes to.
 */
export async function sendFriendRequest(
  profileId: string,
): Promise<ActionResult<{ state: FriendState }>> {
  if (!Uuid.safeParse(profileId).success) return await fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { data, error } = await supabase.rpc('send_friend_request', { p_to: profileId });
  if (error) return await failDb(error, 'saveThatFailed');
  pushSoon();
  return { ok: true, state: data === 'friends' ? 'friends' : 'sent' };
}

export async function acceptFriendRequest(profileId: string): Promise<ActionResult> {
  if (!Uuid.safeParse(profileId).success) return await fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase.rpc('accept_friend_request', { p_from: profileId });
  if (error) return await failDb(error, 'saveThatFailed');
  pushSoon();
  return { ok: true };
}

/** Take back a request you sent, or quietly decline one you got. */
export async function withdrawFriendRequest(profileId: string): Promise<ActionResult> {
  if (!Uuid.safeParse(profileId).success) return await fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('friend_requests')
    .delete()
    .or(
      `and(from_id.eq.${userId},to_id.eq.${profileId}),and(from_id.eq.${profileId},to_id.eq.${userId})`,
    );
  return error ? await fail('saveThatFailed') : { ok: true };
}

/** End a friendship (both sides; the follows stay). Nobody is told. */
export async function removeFriend(profileId: string): Promise<ActionResult> {
  if (!Uuid.safeParse(profileId).success) return await fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('friends')
    .delete()
    .eq('owner_id', userId)
    .eq('friend_id', profileId);
  return error ? await fail('saveThatFailed') : { ok: true };
}
