import 'server-only';

import { PROFILE_COLUMNS, toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import { likePattern } from '@features/search/query';
import { decodeOffset, encodeOffset } from '@shared/lib/cursor';
import { PAGE_SIZE, type Page } from '@shared/lib/page';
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

export type SuggestionReason = 'mutual' | 'topic' | 'popular';

export type Suggestion = { profile: Profile; followers: number; reason: SuggestionReason };

/** People worth following, with why each was picked: for Explore and the signed-out home. */
export async function getSuggestedProfiles(
  supabase: ServerSupabase,
  limit: number,
  viewerId: string | null,
): Promise<Suggestion[]> {
  // Ranked in the database: people your follows follow, blogs in your topics, then popular
  // ones; never yourself, people you follow, blocked either way, or suspended accounts.
  const { data: picks } = await supabase.rpc('suggested_blogs', { p_limit: limit });
  const ids = (picks ?? []).map((pick) => pick.profile_id).filter((id) => id !== viewerId);
  if (ids.length === 0) return [];
  const [{ data: profiles }, { data: stats }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).in('id', ids),
    supabase.from('profile_stats').select('id, followers').in('id', ids),
  ]);
  const byId = new Map((profiles ?? []).map((row) => [row.id, toProfile(row)]));
  const followers = new Map((stats ?? []).map((row) => [row.id, Number(row.followers ?? 0)]));
  const reasons = new Map((picks ?? []).map((pick) => [pick.profile_id, pick.reason]));
  return ids.flatMap((id) => {
    const profile = byId.get(id);
    return profile
      ? [
          {
            profile,
            followers: followers.get(id) ?? 0,
            reason: reasons.get(id) as SuggestionReason,
          },
        ]
      : [];
  });
}

/** Whether the viewer follows this profile (never themselves). */
export async function isFollowing(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileId: string,
): Promise<boolean> {
  if (!viewerId || viewerId === profileId) return false;
  const { count } = await supabase
    .from('follows')
    .select('*', { count: 'exact', head: true })
    .eq('follower_id', viewerId)
    .eq('followee_id', profileId);
  return (count ?? 0) > 0;
}

/** Which of these profiles the viewer follows. */
export async function getFollowedIds(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileIds: string[],
): Promise<Set<string>> {
  if (!viewerId || profileIds.length === 0) return new Set();
  const { data } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', viewerId)
    .in('followee_id', profileIds);
  return new Set((data ?? []).map((row) => row.followee_id));
}
