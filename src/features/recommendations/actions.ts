'use server';

import { z } from 'zod';
import { fail, failDb, failIssue } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';

const Recommendation = z.object({
  postId: z.string().uuid(),
  note: z.string().trim().max(500, 'max500').default(''),
});

/** Recommend a post to your followers, with an optional note. */
export async function recommend(
  postId: string,
  note = '',
): Promise<ActionResult<{ recommended: true }>> {
  const parsed = Recommendation.safeParse({ postId, note });
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase.from('reposts').insert({
    user_id: userId,
    post_id: parsed.data.postId,
    comment: parsed.data.note,
  });
  // Already recommended (another tab): that's what was asked for.
  if (!error || error.code === '23505') {
    pushSoon();
    return { ok: true, recommended: true };
  }
  return await failDb(error, 'cannotRecommend');
}

/** Take a recommendation back. */
export async function undoRecommend(postId: string): Promise<ActionResult<{ recommended: false }>> {
  if (!z.string().uuid().safeParse(postId).success) return await fail('unknownPost');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error, count } = await supabase
    .from('reposts')
    .delete({ count: 'exact' })
    .eq('user_id', userId)
    .eq('post_id', postId);
  // Nothing deleted can mean it was already undone elsewhere; anything else is an error.
  return error || count === null
    ? await fail('undoRecommendFailed')
    : { ok: true, recommended: false };
}
