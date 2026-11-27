'use server';

import { headers } from 'next/headers';
import { z } from 'zod';

import { withinRateLimit, clientAddress } from '@shared/lib/rate-limit';
import { reportError } from '@shared/lib/report-error';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { viewSource } from './view-source';
import { isBot, viewerKey } from './viewer-key';

/**
 * Views and reads a single address may record a minute. Readers never come near it; a script
 * changing its browser name to count as many readers does (the key for a signed-out reader is
 * made from address and browser), and these feed the writer's stats and the ranked feeds.
 */
const PER_MINUTE = 60;

/**
 * Count a view: at most once per reader per post per day, never the author's own visits or
 * bots. The database function is callable only with the service role, so readers cannot
 * inflate counts by calling it directly.
 */
export async function recordView(
  postId: unknown,
  referrer: unknown = '',
  from: unknown = null,
): Promise<void> {
  const id = z.string().uuid().safeParse(postId);
  const admin = getAdminClient();
  const secret = process.env.VIEW_HASH_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!id.success || !admin || !secret) return;

  const userAgent = (await headers()).get('user-agent') ?? '';
  if (isBot(userAgent)) return;
  if (!(await withinRateLimit('views', PER_MINUTE, 60_000))) return;
  const ip = (await clientAddress()) ?? 'unknown';

  const { userId } = await clientWithViewer();
  if (userId) {
    const { data: post } = await admin
      .from('posts')
      .select('author_id')
      .eq('id', id.data)
      .maybeSingle();
    if (!post || post.author_id === userId) return;
  }
  const { error } = await admin.rpc('record_view', {
    p_post_id: id.data,
    p_viewer: viewerKey({ userId, ip, userAgent, secret }),
    p_source: viewSource(typeof referrer === 'string' ? referrer : '', from),
    // The service role has no identity of its own: who may see the post is decided by this.
    p_viewer_id: userId ?? undefined,
  });
  // The reader never hears of it, so the log has to: a database a migration behind answers
  // PGRST202 (no function with these arguments) and every view goes uncounted.
  if (error) reportError('record-view', error, { code: error.code, post: id.data });
}

/**
 * Count a read (the reader reached the end): the same keyed reader as the view, so it attaches
 * to today's view and counts once; the database ignores it without that view. Never the author's
 * own, never a bot.
 */
export async function recordRead(postId: unknown): Promise<void> {
  const id = z.string().uuid().safeParse(postId);
  const admin = getAdminClient();
  const secret = process.env.VIEW_HASH_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!id.success || !admin || !secret) return;

  const userAgent = (await headers()).get('user-agent') ?? '';
  if (isBot(userAgent)) return;
  if (!(await withinRateLimit('reads', PER_MINUTE, 60_000))) return;
  const ip = (await clientAddress()) ?? 'unknown';
  const { userId } = await clientWithViewer();
  const { error } = await admin.rpc('record_read', {
    p_post_id: id.data,
    p_viewer: viewerKey({ userId, ip, userAgent, secret }),
  });
  if (error) reportError('record-read', error, { code: error.code, post: id.data });
}
