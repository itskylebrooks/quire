'use server';

import { headers } from 'next/headers';
import { z } from 'zod';

import { getAdminClient } from '@shared/lib/supabase/admin';

import { viewSource } from './view-source';
import { signedInClient } from '@shared/lib/supabase/server';

import { isBot, viewerKey } from './viewer-key';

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

  const requestHeaders = await headers();
  const userAgent = requestHeaders.get('user-agent') ?? '';
  if (isBot(userAgent)) return;
  // Behind the hosting proxy these carry the client's address.
  const ip =
    requestHeaders.get('x-real-ip') ??
    requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';

  const { userId } = await signedInClient();
  if (userId) {
    const { data: post } = await admin
      .from('posts')
      .select('author_id')
      .eq('id', id.data)
      .maybeSingle();
    if (!post || post.author_id === userId) return;
  }
  await admin.rpc('record_view', {
    p_post_id: id.data,
    p_viewer: viewerKey({ userId, ip, userAgent, secret }),
    p_source: viewSource(typeof referrer === 'string' ? referrer : '', from),
  });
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

  const requestHeaders = await headers();
  const userAgent = requestHeaders.get('user-agent') ?? '';
  if (isBot(userAgent)) return;
  const ip =
    requestHeaders.get('x-real-ip') ??
    requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const { userId } = await signedInClient();
  await admin.rpc('record_read', {
    p_post_id: id.data,
    p_viewer: viewerKey({ userId, ip, userAgent, secret }),
  });
}
