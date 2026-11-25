'use server';

import { z } from 'zod';
import { fail, failDb, failIssue } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import type { Profile } from '@features/profiles/types';
import { pushSoon } from '@features/push/soon';
import { screenNow } from '@features/screening/screen';

const Body = z.string().trim().min(1, 'writeSomething').max(5000, 'tooLong');
const Target = z.object({
  postId: z.string().uuid(),
  parentId: z.number().int().positive().nullable(),
});

export async function addComment(
  postId: string,
  body: string,
  parentId: number | null,
): Promise<ActionResult<{ id: number }>> {
  const parsed = Body.safeParse(body);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const target = Target.safeParse({ postId, parentId });
  if (!target.success) return await fail('cannotComment');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');

  const { data, error } = await supabase
    .from('comments')
    .insert({
      post_id: target.data.postId,
      author_id: userId,
      parent_id: target.data.parentId,
      body: parsed.data,
    })
    .select('id')
    .single();
  if (error || !data) return await failDb(error, 'cannotComment');
  // A comment whose links fail waits for a moderator (src/features/screening).
  await screenNow('comment', data.id);
  pushSoon();
  return { ok: true, id: data.id };
}

export async function editComment(id: number, body: string): Promise<ActionResult> {
  const parsed = Body.safeParse(body);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  const { count } = await supabase
    .from('comments')
    .update({ body: parsed.data }, { count: 'exact' })
    .eq('id', id)
    .eq('author_id', userId);
  if (!count) return await fail('commentSaveFailed');
  await screenNow('comment', id);
  return { ok: true };
}

export async function deleteComment(id: number): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  // The comment's author or the post's author may delete. A comment with replies is blanked
  // instead, so other people's replies stay.
  const { error } = await supabase.rpc('delete_comment', { p_comment_id: id });
  return error ? await fail('commentDeleteFailed') : { ok: true };
}

export async function toggleCommentLike(
  commentId: number,
): Promise<ActionResult<{ liked: boolean }>> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  const { count } = await supabase
    .from('comment_likes')
    .delete({ count: 'exact' })
    .eq('comment_id', commentId)
    .eq('user_id', userId);
  if (count && count > 0) return { ok: true, liked: false };
  const { error } = await supabase
    .from('comment_likes')
    .insert({ comment_id: commentId, user_id: userId });
  if (error) return await failDb(error, 'likeFailed');
  pushSoon();
  return { ok: true, liked: true };
}

/** Someone to mention, as the list under @ shows them. */
export type MentionSuggestion = Profile & { friend: boolean };

const MentionQuery = z.object({
  postId: z.string().uuid(),
  query: z.string().max(33),
});

/** The people offered while typing an @handle in a comment on this post (best first). */
export async function suggestMentions(postId: string, query: string): Promise<MentionSuggestion[]> {
  const parsed = MentionQuery.safeParse({ postId, query });
  if (!parsed.success) return [];
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return [];
  const { data } = await supabase.rpc('mention_suggestions', {
    p_query: parsed.data.query,
    p_post: parsed.data.postId,
  });
  return (data ?? []).map((row) => ({
    id: row.profile_id,
    handle: row.handle,
    displayName: row.display_name,
    bio: '',
    avatarUrl: row.avatar_url,
    friend: row.friend,
  }));
}
