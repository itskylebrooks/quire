'use server';

import { z } from 'zod';

import type { Profile } from '@features/profiles/types';
import { allow } from '@shared/lib/rate-limit';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { searchBlogs, searchPostsPage } from './queries';
import { MAX_QUERY_LENGTH } from './query';

export type QuickResult = {
  posts: Array<{
    id: string;
    title: string;
    slug: string;
    authorHandle: string;
    authorName: string;
  }>;
  blogs: Profile[];
};

const POSTS = 6;
const BLOGS = 4;

/** The search popup's results while typing: a few posts and blogs, best matches first. */
export async function quickSearch(q: unknown): Promise<QuickResult> {
  const parsed = z.string().trim().min(1).max(MAX_QUERY_LENGTH).safeParse(q);
  if (!parsed.success) return { posts: [], blogs: [] };
  // Typing fires a lookup every pause; a person never needs more than this.
  if (!(await allow('search', 60, 60_000))) return { posts: [], blogs: [] };
  const supabase = await createSupabaseServerClient();
  const [page, blogs] = await Promise.all([
    searchPostsPage(supabase, parsed.data),
    searchBlogs(supabase, parsed.data),
  ]);
  return {
    posts: page.items.slice(0, POSTS).map((post) => ({
      id: post.id,
      title: post.title,
      slug: post.slug,
      authorHandle: post.author.handle,
      authorName: post.author.displayName || `@${post.author.handle}`,
    })),
    blogs: blogs.slice(0, BLOGS),
  };
}
