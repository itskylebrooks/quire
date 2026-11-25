'use server';

import { z } from 'zod';

import { getBlogPage } from '@features/blog/queries';
import { getFeedPage } from '@features/feed/queries';
import { type Page } from '@shared/lib/page';
import type { PostSummary } from '@features/posts/types';
import { searchPostsPage } from '@features/search/queries';
import { getTopicPage } from '@features/topics/feed';
import { TOPIC_SLUG } from '@features/topics/types';
import { MAX_QUERY_LENGTH } from '@features/search/query';
import { getFollowPage } from '@features/social/queries';
import type { FollowEntry } from '@features/social/types';
import { feature } from '@shared/lib/features-server';
import { withinRateLimit } from '@shared/lib/rate-limit';
import { createSupabaseServerClient, clientWithViewer } from '@shared/lib/supabase/server';

// "Load more" for every paged list. These are public endpoints, so every argument is
// validated; row-level security still decides what any caller can see. Lists of a hidden
// feature (@shared/lib/features) come back empty.

const Cursor = z.string().min(1).max(200);
const Id = z.string().uuid();
const EMPTY = { items: [], nextCursor: null };

export async function loadFeedPage(tab: unknown, cursor: unknown): Promise<Page<PostSummary>> {
  const args = z
    .object({ tab: z.enum(['following', 'topics', 'trending']), cursor: Cursor })
    .safeParse({ tab, cursor });
  if (!args.success) return EMPTY;
  if (args.data.tab !== 'following' && !(await feature(args.data.tab))) return EMPTY;
  const { supabase, userId } = await clientWithViewer();
  return getFeedPage(supabase, args.data.tab, userId, args.data.cursor);
}

export async function loadBlogPage(
  authorId: unknown,
  sectionId: unknown,
  search: unknown,
  cursor: unknown,
): Promise<Page<PostSummary>> {
  const args = z
    .object({
      authorId: Id,
      sectionId: Id.nullable(),
      search: z.string().max(MAX_QUERY_LENGTH).nullable(),
      cursor: Cursor,
    })
    .safeParse({ authorId, sectionId, search, cursor });
  if (!args.success) return EMPTY;
  const supabase = await createSupabaseServerClient();
  return getBlogPage(supabase, args.data.authorId, args.data);
}

export async function loadSearchPage(search: unknown, cursor: unknown): Promise<Page<PostSummary>> {
  const args = z
    .object({ search: z.string().max(MAX_QUERY_LENGTH), cursor: Cursor })
    .safeParse({ search, cursor });
  if (!args.success || !(await feature('explore'))) return EMPTY;
  if (!(await withinRateLimit('search', 60, 60_000))) return EMPTY;
  return searchPostsPage(await createSupabaseServerClient(), args.data.search, args.data.cursor);
}

/**
 * A page of the lists dialog: followers or following (ordered for the viewer by follow_list),
 * optionally narrowed by name or handle.
 */
export async function loadFollowPage(
  profileId: unknown,
  tab: unknown,
  query: unknown,
  cursor: unknown,
): Promise<Page<FollowEntry>> {
  const args = z
    .object({
      profileId: Id,
      tab: z.enum(['followers', 'following']),
      query: z.string().trim().max(MAX_QUERY_LENGTH).nullable(),
      cursor: Cursor.nullable(),
    })
    .safeParse({ profileId, tab, query, cursor });
  if (!args.success) return EMPTY;
  const { supabase, userId } = await clientWithViewer();
  const q = args.data.query || null;
  return getFollowPage(supabase, args.data.profileId, args.data.tab, userId, q, args.data.cursor);
}

export async function loadTopicPage(
  topic: unknown,
  sort: unknown,
  cursor: unknown,
): Promise<Page<PostSummary>> {
  const args = z
    .object({
      topic: z.string().regex(TOPIC_SLUG),
      sort: z.enum(['top', 'latest']),
      cursor: Cursor,
    })
    .safeParse({ topic, sort, cursor });
  if (!args.success || !(await feature('topics'))) return EMPTY;
  const supabase = await createSupabaseServerClient();
  return getTopicPage(supabase, args.data.topic, args.data.sort, args.data.cursor);
}
