'use server';

import { z } from 'zod';

import { fail } from '@i18n/fail';
import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';

const Uuid = z.string().uuid();

/** Get (or stop getting) new posts from one blog by email. */
export async function setBlogEmails(
  authorId: string,
  on: boolean,
): Promise<ActionResult<{ muted: boolean }>> {
  if (!Uuid.safeParse(authorId).success) return fail('noSuchBlog');
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const { error } = on
    ? await supabase
        .from('email_muted_blogs')
        .delete()
        .eq('user_id', userId)
        .eq('author_id', authorId)
    : await supabase
        .from('email_muted_blogs')
        .upsert(
          { user_id: userId, author_id: authorId },
          { onConflict: 'user_id,author_id', ignoreDuplicates: true },
        );
  return error ? fail('saveThatFailed') : { ok: true, muted: !on };
}

const Prefs = z.object({
  newPosts: z.boolean(),
  activity: z.boolean(),
  mentions: z.boolean(),
  digestFollowing: z.boolean(),
  digestTrending: z.boolean(),
});

/** Settings → Notifications: the email column, and the weekly digest. */
export async function saveEmailSettings(
  input: z.input<typeof Prefs>,
): Promise<ActionResult<{ nextDigestAt: string | null }>> {
  const parsed = Prefs.safeParse(input);
  if (!parsed.success) return fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const { data, error } = await supabase
    .from('account_settings')
    .update({
      email_new_posts: parsed.data.newPosts,
      email_activity: parsed.data.activity,
      email_mentions: parsed.data.mentions,
      digest_following: parsed.data.digestFollowing,
      digest_trending: parsed.data.digestTrending,
    })
    .eq('user_id', userId)
    .select('digest_next_at')
    .single();
  return error || !data ? fail('saveThatFailed') : { ok: true, nextDigestAt: data.digest_next_at };
}
