import 'server-only';

import { type SummaryRow, toSummaries } from '@features/posts/queries';
import { type Page, PAGE_SIZE, pageOf } from '@shared/lib/page';
import type { PostSummary } from '@features/posts/types';
import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import { decodeOffset, encodeOffset } from '@shared/lib/cursor';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import { likePattern, searchTerms, toPrefixTsQuery } from './query';

/** Posts matching a search across Quire, best matches first. */
export async function searchPostsPage(
  supabase: ServerSupabase,
  search: string,
  cursor: string | null = null,
): Promise<Page<PostSummary>> {
  const query = toPrefixTsQuery(search);
  const offset = cursor === null ? 0 : decodeOffset(cursor);
  if (!query || offset === null) return { items: [], nextCursor: null };
  const { data } = await supabase.rpc('search_posts', {
    p_query: query,
    p_offset: offset,
    p_limit: PAGE_SIZE + 1,
  });
  const { items, more } = pageOf(data ?? []);
  return {
    items: await toSummaries(supabase, items as SummaryRow[]),
    nextCursor: more ? encodeOffset(offset + PAGE_SIZE) : null,
  };
}

/** Blogs whose handle or name contains the search (whole phrase, case-insensitive). */
export async function searchBlogs(supabase: ServerSupabase, search: string): Promise<Profile[]> {
  const phrase = searchTerms(search).join(' ');
  if (!phrase) return [];
  const pattern = likePattern(phrase);
  const columns = 'id, handle, display_name, bio, avatar_url';
  const [byHandle, byName] = await Promise.all([
    supabase.from('profiles').select(columns).ilike('handle', pattern).limit(10),
    supabase.from('profiles').select(columns).ilike('display_name', pattern).limit(10),
  ]);
  const seen = new Map<string, Profile>();
  for (const row of [...(byHandle.data ?? []), ...(byName.data ?? [])]) {
    if (!seen.has(row.id)) seen.set(row.id, toProfile(row));
  }
  return [...seen.values()].slice(0, 10);
}
