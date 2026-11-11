import 'server-only';

import webpush from 'web-push';

import { getAdminClient } from '@shared/lib/supabase/admin';

import { isAllowedPushEndpoint } from './endpoints';
import { isModerationNotice } from './kinds';
import { translatorFor } from '@i18n/translator';

import { type PushMessage, type PushTranslate, pushMessage } from './message';

export type PushTarget = { id: number; endpoint: string; p256dh: string; auth: string };

export type DispatchResult = {
  claimed: number;
  sent: number;
  skipped: number;
  removed: number;
  failed: number;
};

/** Notifications older than this when the sender gets to them aren't pushed (they'd be noise). */
const STALE_MS = 60 * 60 * 1000;
const CONCURRENCY = 8;

export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT ?? 'mailto:hello@quire.blog' };
}

// Tests deliver to a fake push service on this machine; never in production.
const allowLocal = () =>
  process.env.PUSH_ALLOW_LOCAL_ENDPOINTS === '1' && process.env.NODE_ENV !== 'production';

/**
 * Send one message to one device. 'gone' means the push service no longer knows the device
 * (it unsubscribed or expired): the caller removes it.
 */
export async function sendToDevice(
  target: PushTarget,
  message: PushMessage,
): Promise<'sent' | 'gone' | 'failed'> {
  const config = pushConfig();
  if (!config || !isAllowedPushEndpoint(target.endpoint, { allowLocal: allowLocal() }))
    return 'failed';
  try {
    await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: config.subject,
          publicKey: config.publicKey,
          privateKey: config.privateKey,
        },
        TTL: 12 * 60 * 60,
        urgency: 'normal',
        timeout: 10_000,
      },
    );
    return 'sent';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? 'gone' : 'failed';
  }
}

async function inBatches<T>(items: T[], run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    await Promise.all(items.slice(i, i + CONCURRENCY).map(run));
  }
}

/**
 * Push every notification that's due and not yet pushed, to each recipient's devices, for the
 * kinds they chose. Safe to run from several places at once: each notification is claimed by
 * exactly one run.
 */
export async function dispatchPush({ limit = 200 } = {}): Promise<DispatchResult> {
  const result: DispatchResult = { claimed: 0, sent: 0, skipped: 0, removed: 0, failed: 0 };
  const db = getAdminClient();
  if (!db || !pushConfig()) return result;

  const { data: claimed, error } = await db.rpc('claim_push_batch', { p_limit: limit });
  if (error || !claimed?.length) return result;
  result.claimed = claimed.length;

  const fresh = claimed.filter(
    (row) => !row.read_at && Date.now() - Date.parse(row.visible_at) < STALE_MS,
  );
  result.skipped += claimed.length - fresh.length;
  if (fresh.length === 0) return result;

  const recipients = [...new Set(fresh.map((row) => row.recipient_id))];
  const actorIds = [...new Set(fresh.map((row) => row.actor_id))];
  const postIds = [...new Set(fresh.flatMap((row) => (row.post_id ? [row.post_id] : [])))];
  const [{ data: devices }, { data: people }, { data: posts }, { data: languages }] =
    await Promise.all([
      db
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', recipients),
      db
        .from('profiles')
        .select('id, handle, display_name, push_kinds')
        .in('id', [...new Set([...recipients, ...actorIds])]),
      postIds.length
        ? db
            .from('posts')
            .select('id, slug, title, author:profiles!posts_author_id_fkey(handle)')
            .in('id', postIds)
        : Promise.resolve({ data: [] }),
      db.from('account_settings').select('user_id, locale').in('user_id', recipients),
    ]);
  // Each person's pushes in their own language.
  const localeOf = new Map((languages ?? []).map((row) => [row.user_id, row.locale]));
  const translators = new Map<string, PushTranslate>();
  for (const locale of new Set(['en', ...localeOf.values()])) {
    translators.set(
      locale ?? 'en',
      (await translatorFor(locale, 'PushMessages')) as unknown as PushTranslate,
    );
  }
  const personById = new Map((people ?? []).map((person) => [person.id, person]));
  const postById = new Map((posts ?? []).map((post) => [post.id, post]));
  const devicesOf = new Map<string, PushTarget[]>();
  for (const device of devices ?? []) {
    devicesOf.set(device.user_id, [...(devicesOf.get(device.user_id) ?? []), device]);
  }

  const deliveries: Array<{ target: PushTarget; message: PushMessage }> = [];
  for (const row of fresh) {
    const recipient = personById.get(row.recipient_id);
    const targets = devicesOf.get(row.recipient_id) ?? [];
    const wanted = isModerationNotice(row.kind) || (recipient?.push_kinds ?? []).includes(row.kind);
    const actor = personById.get(row.actor_id);
    const post = row.post_id ? postById.get(row.post_id) : undefined;
    const message = wanted
      ? pushMessage(
          {
            kind: row.kind,
            actor: actor ? { handle: actor.handle, displayName: actor.display_name } : null,
            post: post?.author
              ? { slug: post.slug, title: post.title, authorHandle: post.author.handle }
              : null,
            commentId: row.comment_id,
            emoji: row.emoji,
            postId: row.post_id,
            invited: (row.data as { invited?: unknown } | null)?.invited === true,
            held: typeof (row.data as { check?: unknown } | null)?.check === 'string',
          },
          translators.get(localeOf.get(row.recipient_id) ?? 'en') ?? translators.get('en'),
        )
      : null;
    if (!message || targets.length === 0) {
      result.skipped += 1;
      continue;
    }
    for (const target of targets) deliveries.push({ target, message });
  }

  const gone: number[] = [];
  const used: number[] = [];
  await inBatches(deliveries, async ({ target, message }) => {
    const outcome = await sendToDevice(target, message);
    if (outcome === 'sent') {
      result.sent += 1;
      used.push(target.id);
    } else if (outcome === 'gone') gone.push(target.id);
    else result.failed += 1;
  });
  if (gone.length) {
    await db
      .from('push_subscriptions')
      .delete()
      .in('id', [...new Set(gone)]);
    result.removed = new Set(gone).size;
  }
  if (used.length) {
    await db
      .from('push_subscriptions')
      .update({ last_used_at: new Date().toISOString() })
      .in('id', [...new Set(used)]);
  }
  return result;
}
