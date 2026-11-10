import 'server-only';

import { NOTIFICATION_KINDS, isModerationKind } from '@features/notifications/types';
import { envFeatures } from '@shared/lib/features';
import { getAdminClient } from '@shared/lib/supabase/admin';

import { dailyLimit } from './budget';
import { mailer, sendMail } from './send';
import {
  type ActivityItem,
  type DigestEntry,
  activityEmail,
  digestEmail,
  newPostEmail,
  type MessageItem,
  messagesEmail,
} from './templates';

/** Notices from moderators, kept a year rather than 30 days. */
const MODERATION_KINDS = NOTIFICATION_KINDS.filter(isModerationKind);

export type EmailDispatchResult = {
  sent: number;
  skipped: number;
  failed: number;
  digests: number;
  activity: number;
  messages: number;
};

/** Run `work` over `items`, a few at a time (SMTP servers dislike floods). */
async function inBatches<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(work));
  }
}

/**
 * Send what's due: the daily replies emails, messages emails, an email for each new post to
 * followers who want them, and the weekly digests. Each email is claimed once, so concurrent
 * runs never send twice; a send that fails goes back in the queue for a later try.
 *
 * Everything comes out of a daily budget (EMAIL_DAILY_LIMIT, budget.ts), taken before claiming,
 * so a busy day stops at the budget instead of at the provider's quota, and what's left waits for
 * the next day. Replies and messages come first: they're one per person and about that person.
 * Nothing happens without an SMTP server (SMTP_URL) and the service-role key.
 */
export async function dispatchEmail({ limit = 100 } = {}): Promise<EmailDispatchResult> {
  const result: EmailDispatchResult = {
    sent: 0,
    skipped: 0,
    failed: 0,
    digests: 0,
    activity: 0,
    messages: 0,
  };
  const admin = getAdminClient();
  if (!admin || !mailer()) return result;

  const budget = dailyLimit(process.env.EMAIL_DAILY_LIMIT);
  /** Take up to `want` sends from today's budget; returns how many were granted. */
  const take = async (want: number) => {
    const { data, error } = await admin.rpc('take_email_budget', {
      p_want: want,
      p_limit: budget,
    });
    if (error) throw error;
    return data ?? 0;
  };
  /** Return what was taken and not sent. */
  const giveBack = async (count: number) => {
    if (count > 0) await admin.rpc('give_back_email_budget', { p_count: count });
  };

  // Replies, once a day.
  const activityAllowance = await take(50);
  if (activityAllowance > 0) {
    const { data: activity, error: activityError } = await admin.rpc('claim_activity_emails', {
      p_limit: activityAllowance,
    });
    if (activityError) {
      await giveBack(activityAllowance);
      throw activityError;
    }
    const retryUsers: string[] = [];
    await inBatches(activity ?? [], 5, async (row) => {
      const items = (row.items ?? []) as ActivityItem[];
      if (items.length === 0) {
        result.skipped += 1;
        return;
      }
      const mail = await activityEmail(row.locale, row.user_id, items.slice(0, 20));
      if (await sendMail({ to: row.email, ...mail })) result.activity += 1;
      else {
        retryUsers.push(row.user_id);
        result.failed += 1;
      }
    });
    if (retryUsers.length > 0) {
      await admin.rpc('release_activity_emails', { p_users: retryUsers });
    }
    await giveBack(activityAllowance - result.activity);
  }

  // Messages: who wrote, once per unread stretch, for those who asked for it.
  const messagesAllowance = await take(50);
  if (messagesAllowance > 0) {
    const { data: messages, error: messagesError } = await admin.rpc('claim_message_emails', {
      p_limit: messagesAllowance,
    });
    if (messagesError) {
      await giveBack(messagesAllowance);
      throw messagesError;
    }
    await inBatches(messages ?? [], 5, async (row) => {
      const items = (row.items ?? []) as MessageItem[];
      if (items.length === 0) {
        result.skipped += 1;
        return;
      }
      const mail = await messagesEmail(row.locale, row.user_id, items.slice(0, 20));
      if (await sendMail({ to: row.email, ...mail })) result.messages += 1;
      else result.failed += 1;
    });
    await giveBack(messagesAllowance - result.messages);
  }

  // New posts.
  const postsAllowance = await take(limit);
  if (postsAllowance > 0) {
    const { data: due, error } = await admin.rpc('claim_post_emails', {
      p_limit: postsAllowance,
    });
    if (error) {
      await giveBack(postsAllowance);
      throw error;
    }
    const delivered: number[] = [];
    const failed: number[] = [];
    await inBatches(due ?? [], 5, async (row) => {
      if (!row.deliver) {
        result.skipped += 1;
        return;
      }
      const mail = await newPostEmail(row.locale, row.recipient_id, {
        title: row.post_title,
        slug: row.post_slug,
        excerpt: row.post_excerpt,
        authorHandle: row.author_handle,
        authorName: row.author_name,
      });
      if (await sendMail({ to: row.email, ...mail })) {
        delivered.push(row.id);
        result.sent += 1;
      } else {
        failed.push(row.id);
        result.failed += 1;
      }
    });
    if (delivered.length > 0) await admin.rpc('mark_post_emails_delivered', { p_ids: delivered });
    if (failed.length > 0) await admin.rpc('release_post_emails', { p_ids: failed });
    await giveBack(postsAllowance - result.sent);
  }

  // Weekly digests.
  const digestAllowance = await take(50);
  if (digestAllowance > 0) {
    const { data: digests, error: digestError } = await admin.rpc('claim_digests', {
      p_limit: digestAllowance,
    });
    if (digestError) {
      await giveBack(digestAllowance);
      throw digestError;
    }
    const retryDigests: string[] = [];
    await inBatches(digests ?? [], 5, async (digest) => {
      const { data: posts } = await admin.rpc('digest_posts', {
        p_user: digest.user_id,
        p_since: digest.since,
        p_following: digest.following,
        // While Trending is hidden, so is its half of the digest.
        p_trending: digest.trending && envFeatures().trending,
      });
      // A quiet week: nothing to say, so nothing is sent.
      if (!posts || posts.length === 0) {
        result.skipped += 1;
        return;
      }
      const entries: DigestEntry[] = posts.map((post) => ({
        section: post.section === 'trending' ? 'trending' : 'following',
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        authorHandle: post.author_handle,
        authorName: post.author_name,
      }));
      const mail = await digestEmail(digest.locale, digest.user_id, entries);
      if (await sendMail({ to: digest.email, ...mail })) result.digests += 1;
      else {
        retryDigests.push(digest.user_id);
        result.failed += 1;
      }
    });
    if (retryDigests.length > 0) await admin.rpc('retry_digests', { p_users: retryDigests });
    await giveBack(digestAllowance - result.digests);
  }

  // Notifications are pointers to things kept elsewhere (the comment, the follower), so they go
  // after 30 days; moderators' notices, which explain decisions, after a year.
  const days = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  await admin
    .from('notifications')
    .delete()
    .lt('created_at', days(30))
    .not('kind', 'in', `(${MODERATION_KINDS.join(',')})`);
  await admin.from('notifications').delete().lt('created_at', days(365));
  // Reading history: who read what is forgotten after 90 days (the counts stay for a year).
  await admin.rpc('forget_old_views');
  // Accounts whose sign-in code was never entered, after a week.
  await admin.rpc('forget_unconfirmed_accounts');

  return result;
}
