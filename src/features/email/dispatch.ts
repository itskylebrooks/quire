import 'server-only';

import { NOTIFICATION_KINDS, isModerationKind } from '@features/notifications/types';
import { envFeatures } from '@shared/lib/features';
import { getAdminClient } from '@shared/lib/supabase/admin';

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
 * Send what's due: an email for each new post to followers who want them, the weekly digests,
 * and the daily replies emails. Each email is claimed once, so concurrent runs never send twice;
 * a send that fails goes back in the queue for a later try.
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

  // New posts.
  const { data: due, error } = await admin.rpc('claim_post_emails', { p_limit: limit });
  if (error) throw error;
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

  // Weekly digests.
  const { data: digests, error: digestError } = await admin.rpc('claim_digests', { p_limit: 50 });
  if (digestError) throw digestError;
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

  // Replies, once a day.
  const { data: activity, error: activityError } = await admin.rpc('claim_activity_emails', {
    p_limit: 50,
  });
  if (activityError) throw activityError;
  await inBatches(activity ?? [], 5, async (row) => {
    const items = (row.items ?? []) as ActivityItem[];
    if (items.length === 0) {
      result.skipped += 1;
      return;
    }
    const mail = await activityEmail(row.locale, row.user_id, items.slice(0, 20));
    if (await sendMail({ to: row.email, ...mail })) result.activity += 1;
    else result.failed += 1;
  });

  // Messages: who wrote, once per unread stretch, for those who asked for it.
  const { data: messages, error: messagesError } = await admin.rpc('claim_message_emails', {
    p_limit: 50,
  });
  if (messagesError) throw messagesError;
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
