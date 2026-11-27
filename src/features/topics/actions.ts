'use server';

import { z } from 'zod';
import { fail, failDb } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { TOPIC_SLUG } from './types';

const Slug = z.string().regex(TOPIC_SLUG);

export async function setTopicFollow(
  slug: string,
  follow: boolean,
): Promise<ActionResult<{ following: boolean }>> {
  if (!Slug.safeParse(slug).success) return await fail('unknownTopic');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  if (!follow) {
    const { error } = await supabase
      .from('topic_follows')
      .delete()
      .eq('user_id', userId)
      .eq('topic', slug);
    return error ? await fail('unfollowFailed') : { ok: true, following: false };
  }
  const { error } = await supabase.from('topic_follows').insert({ user_id: userId, topic: slug });
  if (!error || error.code === '23505') return { ok: true, following: true };
  return await failDb(error, 'followFailed');
}

/** Follow several topics at once (the welcome step). Unknown slugs are ignored. */
export async function followTopics(slugs: string[]): Promise<ActionResult> {
  const parsed = z.array(Slug).max(30).safeParse(slugs);
  if (!parsed.success) return await fail('unknownTopic');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  if (parsed.data.length === 0) return { ok: true };
  const { error } = await supabase.from('topic_follows').upsert(
    parsed.data.map((topic) => ({ user_id: userId, topic })),
    { onConflict: 'user_id,topic', ignoreDuplicates: true },
  );
  return error ? await fail('topicsFollowFailed') : { ok: true };
}
