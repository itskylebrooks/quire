'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fail, failIssue } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';

// Every action runs as the signed-in moderator; the database checks the role and records the
// decision. These only validate input and translate errors.

const Reason = z.string().trim().max(500, 'reasonTooLong').default('');
const Uuid = z.string().uuid();
const CommentId = z.number().int().positive();

async function run(
  call: (supabase: Awaited<ReturnType<typeof signedInClient>>['supabase']) => PromiseLike<{
    error: { code?: string; message: string } | null;
  }>,
): Promise<ActionResult> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  const { error } = await call(supabase);
  if (error) {
    return fail(
      error.code === '42501'
        ? error.message.includes('admins')
          ? 'adminsOnly'
          : 'moderatorsOnly'
        : /yourself/.test(error.message)
          ? 'notYourself'
          : /future/.test(error.message)
            ? 'futureTime'
            : /No such/.test(error.message)
              ? 'gone'
              : 'tryAgain',
    );
  }
  revalidatePath('/moderation');
  pushSoon();
  return { ok: true };
}

export async function moderatePost(
  postId: string,
  hide: boolean,
  reason = '',
): Promise<ActionResult> {
  const args = z
    .object({ postId: Uuid, hide: z.boolean(), reason: Reason })
    .safeParse({ postId, hide, reason });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('moderate_post', {
      p_post: args.data.postId,
      p_hide: args.data.hide,
      p_reason: args.data.reason,
    }),
  );
}

export async function moderateComment(
  commentId: number,
  remove: boolean,
  reason = '',
): Promise<ActionResult> {
  const args = z
    .object({ commentId: CommentId, remove: z.boolean(), reason: Reason })
    .safeParse({ commentId, remove, reason });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('moderate_comment', {
      p_comment: args.data.commentId,
      p_remove: args.data.remove,
      p_reason: args.data.reason,
    }),
  );
}

/** Suspend for a number of days, or until lifted (null). */
export async function suspendAccount(
  profileId: string,
  days: number | null,
  reason = '',
  removeComments = false,
): Promise<ActionResult> {
  const args = z
    .object({
      profileId: Uuid,
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]),
      reason: Reason,
    })
    .safeParse({ profileId, days, reason });
  if (!args.success) return await failIssue(args.error.issues);
  const until =
    args.data.days === null
      ? null
      : new Date(Date.now() + args.data.days * 86_400_000).toISOString();
  return run((supabase) =>
    supabase.rpc('suspend_account', {
      p_user: args.data.profileId,
      p_until: until as string,
      p_reason: args.data.reason,
      p_remove_comments: removeComments === true,
    }),
  );
}

export async function unsuspendAccount(profileId: string, reason = ''): Promise<ActionResult> {
  const args = z.object({ profileId: Uuid, reason: Reason }).safeParse({ profileId, reason });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('unsuspend_account', { p_user: args.data.profileId, p_reason: args.data.reason }),
  );
}

export async function dismissReports(
  targetType: string,
  targetId: string,
  reason = '',
): Promise<ActionResult> {
  const args = z
    .object({
      targetType: z.enum(['post', 'comment', 'profile']),
      targetId: z.string().regex(/^[0-9a-f-]{1,64}$/),
      reason: Reason,
    })
    .safeParse({ targetType, targetId, reason });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('dismiss_reports', {
      p_type: args.data.targetType,
      p_id: args.data.targetId,
      p_reason: args.data.reason,
    }),
  );
}

/** Take a post out of Trending and Topics (quietly; it stays everywhere else), or put it back. */
export async function rankPost(
  postId: string,
  ranked: boolean,
  reason = '',
): Promise<ActionResult> {
  const args = z
    .object({ postId: Uuid, ranked: z.boolean(), reason: Reason })
    .safeParse({ postId, ranked, reason });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('rank_post', {
      p_post: args.data.postId,
      p_ranked: args.data.ranked,
      p_reason: args.data.reason,
    }),
  );
}
