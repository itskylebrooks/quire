import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Where two people stand: nothing yet, a request one way or the other, or friends. */
export type FriendState = 'none' | 'sent' | 'received' | 'friends';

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

/** Requests between the viewer and these people: who has asked whom. */
export async function requestsAmong(
  supabase: ServerSupabase,
  viewerId: string | null,
  ids: string[],
): Promise<{ sent: Set<string>; received: Set<string> }> {
  if (!viewerId || ids.length === 0) return { sent: new Set(), received: new Set() };
  const { data } = await supabase
    .from('friend_requests')
    .select('from_id, to_id')
    .or(`from_id.eq.${viewerId},to_id.eq.${viewerId}`);
  const wanted = new Set(ids);
  const sent = new Set<string>();
  const received = new Set<string>();
  for (const row of data ?? []) {
    if (row.from_id === viewerId && wanted.has(row.to_id)) sent.add(row.to_id);
    if (row.to_id === viewerId && wanted.has(row.from_id)) received.add(row.from_id);
  }
  return { sent, received };
}

/** Where the viewer stands with one person. */
export async function friendState(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileId: string,
): Promise<FriendState> {
  if (!viewerId || viewerId === profileId) return 'none';
  const [friends, requests] = await Promise.all([
    friendIdsAmong(supabase, viewerId, [profileId]),
    requestsAmong(supabase, viewerId, [profileId]),
  ]);
  if (friends.has(profileId)) return 'friends';
  if (requests.received.has(profileId)) return 'received';
  if (requests.sent.has(profileId)) return 'sent';
  return 'none';
}
