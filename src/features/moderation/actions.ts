'use server';

import { z } from 'zod';

import type { ActionResult } from '@shared/lib/action-result';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { type ServerSupabase, clientWithViewer } from '@shared/lib/supabase/server';
import { fail, failDb, failIssue } from '@i18n/fail';

import { type ReportInput, ReportSchema, type ReportTarget } from './schema';
import { pushSoon } from '@features/push/soon';

/** Who wrote the reported item, or null when it doesn't exist. */
async function ownerOf(
  supabase: ServerSupabase,
  type: ReportTarget,
  id: string,
): Promise<string | null> {
  // The service role also sees hidden posts, which anyone with the link can report.
  const admin = getAdminClient() ?? supabase;
  if (type === 'message') {
    // The reporter's own client: only a message in a conversation of theirs.
    const { data } = await supabase
      .from('messages')
      .select('sender_id, moderation')
      .eq('id', Number(id))
      .maybeSingle();
    return data && data.moderation === 'visible' ? data.sender_id : null;
  }
  if (type === 'profile') {
    const { data } = await admin.from('profiles').select('id').eq('id', id).maybeSingle();
    return data?.id ?? null;
  }
  if (type === 'post') {
    const { data } = await admin
      .from('posts')
      .select('author_id, status')
      .eq('id', id)
      .maybeSingle();
    return data && data.status !== 'draft' ? data.author_id : null;
  }
  const { data } = await admin
    .from('comments')
    .select('author_id, deleted_at')
    .eq('id', Number(id))
    .maybeSingle();
  return data && !data.deleted_at ? data.author_id : null;
}

export async function reportContent(input: ReportInput): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  const parsed = ReportSchema.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { targetType, targetId, reason, details, goodFaith } = parsed.data;

  const owner = await ownerOf(supabase, targetType, targetId);
  if (!owner) return await fail('gone');
  if (owner === userId) return await fail('cannotReportOwn');

  const { error } = await supabase.from('reports').insert({
    reporter_id: userId,
    target_type: targetType,
    target_id: targetId,
    reason,
    details,
    good_faith: goodFaith,
  });
  // Reporting the same thing twice is fine: the first report stands.
  if (!error || error.code === '23505') {
    pushSoon(); // A report can hide something automatically, and its author is told.
    return { ok: true };
  }
  if (error.message.includes('Report limit')) {
    return await fail('reportLimit');
  }
  return await failDb(error, 'reportFailed');
}

export async function setBlocked(
  profileId: string,
  blocked: boolean,
): Promise<ActionResult<{ blocked: boolean }>> {
  if (!z.string().uuid().safeParse(profileId).success) return await fail('noSuchBlog');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  if (profileId === userId) return await fail('cannotBlockSelf');

  if (!blocked) {
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', userId)
      .eq('blocked_id', profileId);
    return error ? await fail('unblockFailed') : { ok: true, blocked: false };
  }
  const { error } = await supabase
    .from('blocks')
    .insert({ blocker_id: userId, blocked_id: profileId });
  if (!error || error.code === '23505') return { ok: true, blocked: true };
  // 23503: no such profile.
  return fail(error.code === '23503' ? 'noSuchBlog' : 'blockFailed');
}
