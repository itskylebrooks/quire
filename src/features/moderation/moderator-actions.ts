'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fail, failIssue } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';

import { CONTENT_RULES, type ContentRule } from './schema';

// Every action runs as the signed-in moderator; the database checks the role and records the
// decision. These only validate input and translate errors.

const Reason = z.string().trim().max(500, 'reasonTooLong').default('');
/**
 * A decision that restricts someone (hiding, removing, suspending) is a statement of reasons:
 * it names the rule it rests on and says why, and the person affected sees both.
 */
const Statement = z.string().trim().min(1, 'reasonNeeded').max(500, 'reasonTooLong');
const Rule = z.enum(CONTENT_RULES, { message: 'ruleNeeded' });
const Uuid = z.string().uuid();
const CommentId = z.number().int().positive();

async function run(
  call: (supabase: Awaited<ReturnType<typeof clientWithViewer>>['supabase']) => PromiseLike<{
    error: { code?: string; message: string } | null;
  }>,
): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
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
              : /reason is needed/.test(error.message)
                ? 'reasonNeeded'
                : 'tryAgain',
    );
  }
  revalidatePath('/moderation');
  pushSoon();
  return { ok: true };
}

/** Hide a post (with the rule it breaks and why) or restore it. */
export async function moderatePost(
  postId: string,
  hide: boolean,
  reason = '',
  rule: ContentRule | null = null,
): Promise<ActionResult> {
  const args = (
    hide
      ? z.object({ postId: Uuid, hide: z.literal(true), reason: Statement, rule: Rule })
      : z.object({ postId: Uuid, hide: z.literal(false), reason: Reason, rule: z.null() })
  ).safeParse({ postId, hide, reason, rule: hide ? rule : null });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('moderate_post', {
      p_post: args.data.postId,
      p_hide: args.data.hide,
      p_reason: args.data.reason,
      p_rule: args.data.rule ?? '',
    }),
  );
}

/** Remove a comment (with the rule it breaks and why) or restore it. */
export async function moderateComment(
  commentId: number,
  remove: boolean,
  reason = '',
  rule: ContentRule | null = null,
): Promise<ActionResult> {
  const args = (
    remove
      ? z.object({ commentId: CommentId, remove: z.literal(true), reason: Statement, rule: Rule })
      : z.object({ commentId: CommentId, remove: z.literal(false), reason: Reason, rule: z.null() })
  ).safeParse({ commentId, remove, reason, rule: remove ? rule : null });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('moderate_comment', {
      p_comment: args.data.commentId,
      p_remove: args.data.remove,
      p_reason: args.data.reason,
      p_rule: args.data.rule ?? '',
    }),
  );
}

/** Remove a message (with the rule it breaks and why) or restore it. */
export async function moderateMessage(
  messageId: number,
  remove: boolean,
  reason = '',
  rule: ContentRule | null = null,
): Promise<ActionResult> {
  const args = (
    remove
      ? z.object({ messageId: CommentId, remove: z.literal(true), reason: Statement, rule: Rule })
      : z.object({ messageId: CommentId, remove: z.literal(false), reason: Reason, rule: z.null() })
  ).safeParse({ messageId, remove, reason, rule: remove ? rule : null });
  if (!args.success) return await failIssue(args.error.issues);
  return run((supabase) =>
    supabase.rpc('moderate_message', {
      p_message: args.data.messageId,
      p_remove: args.data.remove,
      p_reason: args.data.reason,
      p_rule: args.data.rule ?? '',
    }),
  );
}

/** Suspend for a number of days, or until lifted (null), naming the rule broken and why. */
export async function suspendAccount(
  profileId: string,
  days: number | null,
  reason = '',
  removeComments = false,
  rule: ContentRule | null = null,
): Promise<ActionResult> {
  const args = z
    .object({
      profileId: Uuid,
      days: z.union([z.literal(1), z.literal(7), z.literal(30), z.null()]),
      reason: Statement,
      rule: Rule,
    })
    .safeParse({ profileId, days, reason, rule });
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
      p_rule: args.data.rule,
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

/** A domain as moderators type it: "Example.com", "www.example.com" or a whole link. */
const Site = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => {
    try {
      return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`).hostname;
    } catch {
      return '';
    }
  })
  .transform((host) => host.replace(/^www\./, '').replace(/\.$/, ''))
  .pipe(z.string().regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$/, 'siteInvalid'));

/**
 * Block a site: links to it (or any of its subdomains) in posts, comments and profiles written
 * from now on are held for a moderator. What's already out there isn't checked again.
 */
export async function blockSite(domain: string, note = ''): Promise<ActionResult> {
  const site = Site.safeParse(domain);
  if (!site.success) return await failIssue(site.error.issues);
  const why = z.string().trim().max(200, 'tooLong').safeParse(note);
  if (!why.success) return await failIssue(why.error.issues);
  return run((supabase) => supabase.rpc('block_site', { p_domain: site.data, p_note: why.data }));
}

export async function unblockSite(domain: string): Promise<ActionResult> {
  if (typeof domain !== 'string' || domain.length > 253) return await fail('invalid');
  return run((supabase) => supabase.rpc('unblock_site', { p_domain: domain }));
}
