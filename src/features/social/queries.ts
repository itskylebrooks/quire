import 'server-only';

import { PAGE_SIZE, type Page } from '@features/posts/queries';
import { toProfile } from '@features/profiles/to-profile';
import { likePattern } from '@features/search/query';
import { decodeOffset, encodeOffset } from '@shared/lib/cursor';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import type { FollowEntry, FollowList } from './types';

export type { FollowEntry, FollowList } from './types';

/** Profiles for these ids, in this order, with whether the viewer follows each. */
async function entriesFor(
  supabase: ServerSupabase,
  viewerId: string | null,
  rows: Array<{ id: string; friend: boolean; followsYou: boolean }>,
): Promise<FollowEntry[]> {
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return [];
  const [{ data: profiles }, { data: viewerFollows }] = await Promise.all([
    supabase.from('profiles').select('id, handle, display_name, bio, avatar_url').in('id', ids),
    viewerId
      ? supabase
          .from('follows')
          .select('followee_id')
          .eq('follower_id', viewerId)
          .in('followee_id', ids)
      : Promise.resolve({ data: [] as Array<{ followee_id: string }> }),
  ]);
  const byId = new Map((profiles ?? []).map((row) => [row.id, toProfile(row)]));
  const followed = new Set((viewerFollows ?? []).map((row) => row.followee_id));
  return rows.flatMap(({ id, friend, followsYou }) => {
    const profile = byId.get(id);
    return profile ? [{ profile, viewerFollows: followed.has(id), friend, followsYou }] : [];
  });
}

/**
 * Who follows a blog, or whom it follows, as the lists dialog shows them (follow_list decides
 * the order: on your own lists friends, then mutual follows; on others' the people you follow;
 * then the newest). Optionally narrowed by name or handle.
 */
export async function getFollowPage(
  supabase: ServerSupabase,
  profileId: string,
  list: FollowList,
  viewerId: string | null,
  query: string | null = null,
  cursor: string | null = null,
): Promise<Page<FollowEntry>> {
  const offset = cursor === null ? 0 : decodeOffset(cursor);
  if (offset === null) return { items: [], nextCursor: null };
  const { data } = await supabase.rpc('follow_list', {
    p_profile: profileId,
    p_list: list,
    p_query: query ? likePattern(query) : undefined,
    p_offset: offset,
    p_limit: PAGE_SIZE + 1,
  });
  const rows = data ?? [];
  const items = await entriesFor(
    supabase,
    viewerId,
    rows.slice(0, PAGE_SIZE).map((row) => ({
      id: row.profile_id,
      friend: row.friend,
      followsYou: row.follows_you,
    })),
  );
  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? encodeOffset(offset + PAGE_SIZE) : null,
  };
}
