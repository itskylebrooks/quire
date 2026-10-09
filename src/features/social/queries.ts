import 'server-only';

import { PAGE_SIZE, type Page, pageOf } from '@features/posts/queries';
import { toProfile } from '@features/profiles/to-profile';
import { decodeKeyset, encodeKeyset } from '@shared/lib/cursor';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import type { FollowEntry, FollowList } from './types';

export type { FollowEntry, FollowList } from './types';

/**
 * Who follows a blog, or whom it follows: newest first, keyed by when the follow happened and
 * the other person's id. Values in the keyset filter are validated by decodeKeyset.
 */
export async function getFollowPage(
  supabase: ServerSupabase,
  profileId: string,
  list: FollowList,
  viewerId: string | null,
  cursor: string | null = null,
): Promise<Page<FollowEntry>> {
  const after = cursor === null ? null : decodeKeyset(cursor);
  if (cursor !== null && !after) return { items: [], nextCursor: null };
  const own = list === 'followers' ? 'followee_id' : 'follower_id';
  const other = list === 'followers' ? 'follower_id' : 'followee_id';

  let query = supabase
    .from('follows')
    .select('created_at, follower_id, followee_id')
    .eq(own, profileId)
    .order('created_at', { ascending: false })
    .order(other, { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (after) {
    query = query.or(
      `created_at.lt."${after.at}",and(created_at.eq."${after.at}",${other}.lt.${after.id})`,
    );
  }
  const { data } = await query;
  const { items, more } = pageOf(data ?? []);
  const ids = items.map((row) => row[other]);
  if (ids.length === 0) return { items: [], nextCursor: null };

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
  const last = items.at(-1);
  return {
    items: ids.flatMap((id) => {
      const profile = byId.get(id);
      return profile ? [{ profile, viewerFollows: followed.has(id) }] : [];
    }),
    nextCursor: more && last ? encodeKeyset({ at: last.created_at, id: last[other] }) : null,
  };
}
