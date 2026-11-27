'use server';

import { z } from 'zod';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';
import { fail, failDb } from '@i18n/fail';

export async function toggleFollow(
  profileId: string,
): Promise<ActionResult<{ following: boolean }>> {
  if (!z.string().uuid().safeParse(profileId).success) return await fail('noSuchBlog');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  if (userId === profileId) return await fail('cannotFollowSelf');

  const { count } = await supabase
    .from('follows')
    .delete({ count: 'exact' })
    .eq('follower_id', userId)
    .eq('followee_id', profileId);
  if (count && count > 0) return { ok: true, following: false };

  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: userId, followee_id: profileId });
  if (error) return await failDb(error, 'cannotFollow');
  pushSoon();
  return { ok: true, following: true };
}
