import 'server-only';

import { PAGE_SIZE, type Page, pageOf, toSummaries } from '@features/posts/queries';
import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import type { PostSummary } from '@features/posts/types';
import { decodeOffset, encodeOffset } from '@shared/lib/cursor';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/** The reader's saved posts, newest save first. Posts no longer open drop out on their own. */
export async function getSavedPage(
  supabase: ServerSupabase,
  cursor: string | null = null,
): Promise<Page<PostSummary>> {
  const offset = cursor === null ? 0 : decodeOffset(cursor);
  if (offset === null) return { items: [], nextCursor: null };
  const { data } = await supabase.rpc('saved_posts_page', {
    p_offset: offset,
    p_limit: PAGE_SIZE + 1,
  });
  const { items: rows, more } = pageOf(data ?? []);
  return {
    items: await toSummaries(supabase, rows),
    nextCursor: more ? encodeOffset(offset + PAGE_SIZE) : null,
  };
}

export async function isSaved(
  supabase: ServerSupabase,
  postId: string,
  viewerId: string | null,
): Promise<boolean> {
  if (!viewerId) return false;
  const { count } = await supabase
    .from('saved_posts')
    .select('*', { count: 'exact', head: true })
    .eq('post_id', postId)
    .eq('user_id', viewerId);
  return (count ?? 0) > 0;
}

export type WaitingPost = { id: string; slug: string; title: string; author: Profile };

/** The posts that have waited longest on the reader's Read later list (for beside the feed). */
export async function getLongestWaiting(
  supabase: ServerSupabase,
  limit = 5,
): Promise<WaitingPost[]> {
  const { data } = await supabase.rpc('saved_posts_page', {
    p_offset: 0,
    p_limit: limit,
    p_oldest: true,
  });
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: authors } = await supabase
    .from('profiles')
    .select('id, handle, display_name, bio, avatar_url')
    .in('id', [...new Set(rows.map((row) => row.author_id))]);
  const byId = new Map((authors ?? []).map((row) => [row.id, toProfile(row)]));
  return rows.flatMap((row) => {
    const author = byId.get(row.author_id);
    return author ? [{ id: row.id, slug: row.slug, title: row.title, author }] : [];
  });
}
