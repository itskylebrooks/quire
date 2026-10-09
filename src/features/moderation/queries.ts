import 'server-only';

import type { Profile } from '@features/profiles/types';
import { toProfile } from '@features/profiles/to-profile';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Everyone the viewer has blocked (block lists are private, so this is only ever your own). */
export async function getBlockedIds(
  supabase: ServerSupabase,
  viewerId: string | null,
): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const { data } = await supabase.from('blocks').select('blocked_id').eq('blocker_id', viewerId);
  return new Set((data ?? []).map((row) => row.blocked_id));
}

export async function isBlocking(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileId: string,
): Promise<boolean> {
  if (!viewerId || viewerId === profileId) return false;
  const { count } = await supabase
    .from('blocks')
    .select('*', { count: 'exact', head: true })
    .eq('blocker_id', viewerId)
    .eq('blocked_id', profileId);
  return (count ?? 0) > 0;
}

/** The viewer's block list, most recent first, for Settings. */
export async function getBlockedProfiles(
  supabase: ServerSupabase,
  viewerId: string,
): Promise<Profile[]> {
  const { data: rows } = await supabase
    .from('blocks')
    .select('blocked_id, created_at')
    .eq('blocker_id', viewerId)
    .order('created_at', { ascending: false })
    .limit(500);
  const ids = (rows ?? []).map((row) => row.blocked_id);
  if (ids.length === 0) return [];
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, handle, display_name, bio, avatar_url')
    .in('id', ids);
  const byId = new Map((profiles ?? []).map((row) => [row.id, toProfile(row)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
