import 'server-only';

import { toSummaries } from '@features/posts/queries';
import { type Page, PAGE_SIZE, pageOf } from '@shared/lib/page';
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

/** The posts that have waited longest on the reader's Read later list (for beside the feed). */
export async function getLongestWaiting(
  supabase: ServerSupabase,
  limit = 5,
): Promise<PostSummary[]> {
  const { data } = await supabase.rpc('saved_posts_page', {
    p_offset: 0,
    p_limit: limit,
    p_oldest: true,
  });
  return toSummaries(supabase, data ?? []);
}
