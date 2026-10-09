import 'server-only';

import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/**
 * Whether a blog's new posts reach the viewer by email: null when they don't get new-post
 * emails at all (so there is nothing to switch per blog) or aren't signed in.
 */
export async function getBlogEmailState(
  supabase: ServerSupabase,
  viewerId: string | null,
  authorId: string,
): Promise<{ muted: boolean } | null> {
  if (!viewerId) return null;
  const [{ data: settings }, { count }] = await Promise.all([
    supabase
      .from('account_settings')
      .select('email_new_posts')
      .eq('user_id', viewerId)
      .maybeSingle(),
    supabase
      .from('email_muted_blogs')
      .select('author_id', { count: 'exact', head: true })
      .eq('user_id', viewerId)
      .eq('author_id', authorId),
  ]);
  if (!settings?.email_new_posts) return null;
  return { muted: (count ?? 0) > 0 };
}

export type EmailSettings = {
  newPosts: boolean;
  activity: boolean;
  mentions: boolean;
  digestFollowing: boolean;
  digestTrending: boolean;
  nextDigestAt: string | null;
  muted: Profile[];
};

/** The signed-in person's email preferences, for Settings. */
export async function getEmailSettings(
  supabase: ServerSupabase,
  userId: string,
): Promise<EmailSettings> {
  const [{ data: settings }, { data: muted }] = await Promise.all([
    supabase
      .from('account_settings')
      .select(
        'email_new_posts, email_activity, email_mentions, digest_following, digest_trending, digest_next_at',
      )
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('email_muted_blogs')
      .select(
        'author:profiles!email_muted_blogs_author_id_fkey(id, handle, display_name, bio, avatar_url)',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);
  return {
    newPosts: settings?.email_new_posts ?? false,
    activity: settings?.email_activity ?? false,
    mentions: settings?.email_mentions ?? false,
    digestFollowing: settings?.digest_following ?? false,
    digestTrending: settings?.digest_trending ?? false,
    nextDigestAt: settings?.digest_next_at ?? null,
    muted: (muted ?? []).flatMap((row) => (row.author ? [toProfile(row.author)] : [])),
  };
}
