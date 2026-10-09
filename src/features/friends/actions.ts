'use server';

import { z } from 'zod';

import { fail } from '@i18n/fail';
import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';

const Uuid = z.string().uuid();

/**
 * Put someone on your friends list, or take them off. Nobody is told either way; the list only
 * decides who sees your Friends posts.
 */
export async function setFriend(profileId: string, on: boolean): Promise<ActionResult> {
  if (!Uuid.safeParse(profileId).success) return await fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  if (profileId === userId) return await fail('invalid');
  const { error } = on
    ? await supabase
        .from('friends')
        .upsert(
          { owner_id: userId, friend_id: profileId },
          { onConflict: 'owner_id,friend_id', ignoreDuplicates: true },
        )
    : await supabase.from('friends').delete().eq('owner_id', userId).eq('friend_id', profileId);
  return error ? await fail('saveThatFailed') : { ok: true };
}
