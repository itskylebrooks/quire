import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

export type EmailSettings = {
  newPosts: boolean;
  activity: boolean;
  mentions: boolean;
  messages: boolean;
  digestFollowing: boolean;
  digestTrending: boolean;
  nextDigestAt: string | null;
};

/** The signed-in person's email preferences, for Settings. */
export async function getEmailSettings(
  supabase: ServerSupabase,
  userId: string,
): Promise<EmailSettings> {
  const { data: settings } = await supabase
    .from('account_settings')
    .select(
      'email_new_posts, email_activity, email_mentions, email_messages, digest_following, digest_trending, digest_next_at',
    )
    .eq('user_id', userId)
    .maybeSingle();
  return {
    newPosts: settings?.email_new_posts ?? false,
    activity: settings?.email_activity ?? false,
    mentions: settings?.email_mentions ?? false,
    messages: settings?.email_messages ?? false,
    digestFollowing: settings?.digest_following ?? false,
    digestTrending: settings?.digest_trending ?? false,
    nextDigestAt: settings?.digest_next_at ?? null,
  };
}
