import 'server-only';

import { SUMMARY_COLUMNS, type SummaryRow, toSummaries } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { getProfileByHandle } from '@features/profiles/queries';
import { toProfile } from '@features/profiles/to-profile';
import { toPrefixTsQuery } from '@features/search/query';
import { decodeKeyset, encodeKeyset } from '@shared/lib/cursor';
import { PAGE_SIZE, type Page, pageOf } from '@shared/lib/page';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import type { Blog, Section } from './types';

const keysetAfter = (row: { live_at: string | null; id: string | null } | undefined) =>
  row?.live_at && row.id ? encodeKeyset({ at: row.live_at, id: row.id }) : null;

/** A blog by its handle: who writes it, its settings, its numbers and its sections. */
export async function getBlog(supabase: ServerSupabase, handle: string): Promise<Blog | null> {
  const row = await getProfileByHandle(supabase, handle);
  // An account still on its temporary handle has no blog yet.
  if (!row || isPlaceholderHandle(row.handle)) return null;
  const [stats, sections] = await Promise.all([
    supabase.from('profile_stats').select('followers, following, posts').eq('id', row.id).single(),
    supabase
      .from('sections')
      .select('id, slug, title, audience')
      .eq('owner_id', row.id)
      .order('position')
      .returns<Section[]>(),
  ]);
  return {
    profile: toProfile(row),
    settings: {
      links: row.links,
      showSections: row.show_sections,
      notifyNewPosts: row.notify_new_posts,
      searchable: row.searchable,
      showFollows: row.show_follows,
    },
    stats: {
      followers: Number(stats.data?.followers ?? 0),
      following: Number(stats.data?.following ?? 0),
      posts: Number(stats.data?.posts ?? 0),
    },
    sections: sections.data ?? [],
  };
}

/**
 * How many posts the section menu lists under each choice, counted as the page lists them: every
 * live post the viewer may see (Friends ones for friends), so a number always matches the list it
 * opens. Two queries: all of them, and the ones in any section with their sections.
 */
export async function getSectionCounts(
  supabase: ServerSupabase,
  authorId: string,
): Promise<{ all: number; bySection: Map<string, number> }> {
  const [all, linked] = await Promise.all([
    supabase
      .from('visible_posts')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', authorId),
    supabase
      .from('visible_posts')
      .select('post_sections!inner(section_id)')
      .eq('author_id', authorId)
      .returns<Array<{ post_sections: Array<{ section_id: string }> }>>(),
  ]);
  const bySection = new Map<string, number>();
  for (const post of linked.data ?? []) {
    for (const { section_id } of post.post_sections) {
      bySection.set(section_id, (bySection.get(section_id) ?? 0) + 1);
    }
  }
  return { all: all.count ?? 0, bySection };
}

/**
 * A page of one blog: newest first, optionally within a section or matching a search. On the
 * first page of the plain blog view the pinned posts (up to three, newest first) lead, and are
 * left out of later pages.
 */
export async function getBlogPage(
  supabase: ServerSupabase,
  authorId: string,
  options: { sectionId?: string | null; search?: string | null; cursor?: string | null } = {},
): Promise<Page<PostSummary>> {
  const cursor = options.cursor ?? null;
  const after = cursor === null ? null : decodeKeyset(cursor);
  if (cursor !== null && !after) return { items: [], nextCursor: null };
  const query = options.search ? toPrefixTsQuery(options.search) : null;
  if (options.search && !query) return { items: [], nextCursor: null };
  const plainView = !options.sectionId && !query;

  const [{ data }, pinned] = await Promise.all([
    supabase.rpc('blog_posts', {
      p_author_id: authorId,
      p_section_id: options.sectionId ?? undefined,
      p_query: query ?? undefined,
      p_exclude_pinned: plainView,
      p_before_at: after?.at,
      p_before_id: after?.id,
      p_limit: PAGE_SIZE + 1,
    }),
    plainView && !after
      ? supabase
          .from('listed_posts')
          .select(SUMMARY_COLUMNS)
          .eq('author_id', authorId)
          .eq('pinned', true)
          .order('published_at', { ascending: false })
          .limit(3)
          .returns<SummaryRow[]>()
      : Promise.resolve({ data: [] as SummaryRow[] }),
  ]);
  const { items, more } = pageOf(data ?? []);
  return {
    items: await toSummaries(supabase, [...(pinned.data ?? []), ...(items as SummaryRow[])]),
    nextCursor: more ? keysetAfter(items.at(-1)) : null,
  };
}
