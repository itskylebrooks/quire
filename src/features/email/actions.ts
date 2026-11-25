'use server';

import { z } from 'zod';

import { fail } from '@i18n/fail';
import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

const Prefs = z.object({
  newPosts: z.boolean(),
  activity: z.boolean(),
  mentions: z.boolean(),
  messages: z.boolean(),
  digestFollowing: z.boolean(),
  digestTrending: z.boolean(),
});

/** Settings → Notifications: the email column, and the weekly digest. */
export async function saveEmailSettings(
  input: z.input<typeof Prefs>,
): Promise<ActionResult<{ nextDigestAt: string | null }>> {
  const parsed = Prefs.safeParse(input);
  if (!parsed.success) return fail('invalid');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  const { data, error } = await supabase
    .from('account_settings')
    .update({
      email_new_posts: parsed.data.newPosts,
      email_activity: parsed.data.activity,
      email_mentions: parsed.data.mentions,
      email_messages: parsed.data.messages,
      digest_following: parsed.data.digestFollowing,
      digest_trending: parsed.data.digestTrending,
    })
    .eq('user_id', userId)
    .select('digest_next_at')
    .single();
  return error || !data ? fail('saveThatFailed') : { ok: true, nextDigestAt: data.digest_next_at };
}
