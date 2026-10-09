'use server';

import { z } from 'zod';

import { type Page, getBlogPage, getFeedPage } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import { searchPostsPage } from '@features/search/queries';
import { getTopicPage } from '@features/topics/feed';
import { TOPIC_SLUG } from '@features/topics/types';
import { MAX_QUERY_LENGTH } from '@features/search/query';
import { getFollowPage } from '@features/social/queries';
import type { FollowEntry } from '@features/social/types';
import { allow } from '@shared/lib/rate-limit';
import { createSupabaseServerClient, signedInClient } from '@shared/lib/supabase/server';

// "Load more" for every paged list. These are public endpoints, so every argument is
// validated; row-level security still decides what any caller can see.

const Cursor = z.string().min(1).max(200);
const Id = z.string().uuid();
const EMPTY = { items: [], nextCursor: null };

export async function loadFeedPage(tab: unknown, cursor: unknown): Promise<Page<PostSummary>> {
  const args = z
    .object({ tab: z.enum(['following', 'topics', 'trending']), cursor: Cursor })
    .safeParse({ tab, cursor });
  if (!args.success) return EMPTY;
  const { supabase, userId } = await signedInClient();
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
  if (!args.success || !(await allow('search', 60, 60_000))) return EMPTY;
  return searchPostsPage(await createSupabaseServerClient(), args.data.search, args.data.cursor);
}

export async function loadFollowPage(
  profileId: unknown,
  list: unknown,
  cursor: unknown,
): Promise<Page<FollowEntry>> {
  const args = z
    .object({ profileId: Id, list: z.enum(['followers', 'following']), cursor: Cursor })
    .safeParse({ profileId, list, cursor });
  if (!args.success) return EMPTY;
  const { supabase, userId } = await signedInClient();
  return getFollowPage(supabase, args.data.profileId, args.data.list, userId, args.data.cursor);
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
  if (!args.success) return EMPTY;
  const supabase = await createSupabaseServerClient();
  return getTopicPage(supabase, args.data.topic, args.data.sort, args.data.cursor);
}
