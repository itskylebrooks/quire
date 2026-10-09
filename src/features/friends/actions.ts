'use server';

import { z } from 'zod';

import { fail } from '@i18n/fail';
import type { ActionResult } from '@shared/lib/action-result';
import { settlePostImages } from '@features/media/settle';
import { isLive } from '@features/posts/live';
import { editVersion } from '@features/posts/queries';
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

/**
 * Public or Friends, one tap from the editor. Applies at once, live posts included. Returns the
 * post's new edit version, so the open editor's autosave carries on (see editVersion).
 */
export async function setAudience(
  postId: string,
  audience: string,
): Promise<ActionResult<{ version: string }>> {
  const parsed = z
    .object({ postId: Uuid, audience: z.enum(['public', 'friends']) })
    .safeParse({ postId, audience });
  if (!parsed.success) return await fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  const { data: row, error } = await supabase
    .from('posts')
    .update({ audience: parsed.data.audience })
    .eq('id', parsed.data.postId)
    .eq('author_id', userId)
    .select('status, scheduled_at, updated_at, post_drafts(updated_at)')
    .maybeSingle();
  if (error || !row) return await fail('saveThatFailed');
  // Its photos move with it: private for friends, public again otherwise.
  await settlePostImages(parsed.data.postId);
  const live = isLive(row);
  return {
    ok: true,
    version: editVersion(live, row.updated_at, live ? (row.post_drafts?.updated_at ?? null) : null),
  };
}
