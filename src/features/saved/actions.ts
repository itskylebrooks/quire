'use server';

import { z } from 'zod';
import { fail, failDb } from '@i18n/fail';

import type { Page } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { getSavedPage } from './queries';

const Save = z.object({ postId: z.string().uuid(), slug: z.string().min(1).max(200) });

/**
 * Save a post for later. The slug travels along so a link-only post can be saved from its own
 * page, the same way its page is allowed to load it.
 */
export async function savePost(postId: string, slug: string): Promise<ActionResult> {
  const parsed = Save.safeParse({ postId, slug });
  if (!parsed.success) return await fail('unknownPost');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('saved_posts')
    .insert({ user_id: userId, post_id: parsed.data.postId });
  // Already saved (another tab): that's what was asked for.
  if (!error || error.code === '23505') return { ok: true };
  return await failDb(error, 'saveFailed');
}

export async function unsavePost(postId: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(postId).success) return await fail('unknownPost');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('saved_posts')
    .delete()
    .eq('user_id', userId)
    .eq('post_id', postId);
  return error ? await fail('saveFailed') : { ok: true };
}

const EMPTY = { items: [], nextCursor: null };

export async function loadSavedPage(cursor: unknown): Promise<Page<PostSummary>> {
  if (!z.string().min(1).max(200).safeParse(cursor).success) return EMPTY;
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return EMPTY;
  return getSavedPage(supabase, cursor as string);
}
