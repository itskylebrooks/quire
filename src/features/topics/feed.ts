import 'server-only';

import { SUMMARY_COLUMNS, type SummaryRow, toSummaries } from '@features/posts/queries';
import { type Page, PAGE_SIZE, pageOf } from '@shared/lib/page';
import type { PostSummary } from '@features/posts/types';
import { decodeOffset, encodeOffset } from '@shared/lib/cursor';
import type { ServerSupabase } from '@shared/lib/supabase/server';

export type TopicSort = 'top' | 'latest';

/** A page of a topic's posts, ranked in SQL (top: engagement and freshness; latest: newest). */
export async function getTopicPage(
  supabase: ServerSupabase,
  topic: string,
  sort: TopicSort,
  cursor: string | null = null,
): Promise<Page<PostSummary>> {
  const offset = cursor === null ? 0 : decodeOffset(cursor);
  if (offset === null) return { items: [], nextCursor: null };
  const { data: picks } = await supabase.rpc('topic_posts', {
    p_topic: topic,
    p_sort: sort,
    p_offset: offset,
    p_limit: PAGE_SIZE + 1,
  });
  const { items: page, more } = pageOf(picks ?? []);
  const ids = page.map((pick) => pick.post_id);
  if (ids.length === 0) return { items: [], nextCursor: null };
  const { data: rows } = await supabase
    .from('listed_posts')
    .select(SUMMARY_COLUMNS)
    .in('id', ids)
    .returns<SummaryRow[]>();
  const byId = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  return {
    items: ids.flatMap((id) => byId.get(id) ?? []),
    nextCursor: more ? encodeOffset(offset + PAGE_SIZE) : null,
  };
}
