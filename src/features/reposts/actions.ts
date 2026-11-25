'use server';

import { z } from 'zod';
import { fail, failDb, failIssue } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';

const Repost = z.object({
  postId: z.string().uuid(),
  comment: z.string().trim().max(500, 'max500').default(''),
});

export async function repost(
  postId: string,
  comment = '',
): Promise<ActionResult<{ reposted: true }>> {
  const parsed = Repost.safeParse({ postId, comment });
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase.from('reposts').insert({
    user_id: userId,
    post_id: parsed.data.postId,
    comment: parsed.data.comment,
  });
  // Already reposted (another tab): that's what was asked for.
  if (!error || error.code === '23505') {
    pushSoon();
    return { ok: true, reposted: true };
  }
  return await failDb(error, 'cannotRepost');
}

export async function undoRepost(postId: string): Promise<ActionResult<{ reposted: false }>> {
  if (!z.string().uuid().safeParse(postId).success) return await fail('unknownPost');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error, count } = await supabase
    .from('reposts')
    .delete({ count: 'exact' })
    .eq('user_id', userId)
    .eq('post_id', postId);
  // Nothing deleted can mean it was already undone elsewhere; anything else is an error.
  return error || count === null ? await fail('undoRepostFailed') : { ok: true, reposted: false };
}
