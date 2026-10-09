import 'server-only';

import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/** The signed-in person's friends list (row-level security keeps it to their own). */
export async function getFriends(supabase: ServerSupabase, ownerId: string): Promise<Profile[]> {
  const { data } = await supabase
    .from('friends')
    .select('friend:profiles!friends_friend_id_fkey(id, handle, display_name, bio, avatar_url)')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  return (data ?? []).flatMap((row) => (row.friend ? [toProfile(row.friend)] : []));
}

/** Which of these people are on the viewer's friends list. */
export async function friendIdsAmong(
  supabase: ServerSupabase,
  ownerId: string | null,
  ids: string[],
): Promise<Set<string>> {
  if (!ownerId || ids.length === 0) return new Set();
  const { data } = await supabase
    .from('friends')
    .select('friend_id')
    .eq('owner_id', ownerId)
    .in('friend_id', ids);
  return new Set((data ?? []).map((row) => row.friend_id));
}
