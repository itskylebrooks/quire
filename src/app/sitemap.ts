import type { MetadataRoute } from 'next';

import { topicPath } from '@features/topics/types';
import { blogPath, postPath } from '@shared/lib/paths';
import { features } from '@shared/lib/features-server';
import { absoluteUrl } from '@shared/lib/site-url';
import { createSupabasePublicClient } from '@shared/lib/supabase/public';

export const revalidate = 3600;

// One sitemap holds up to 50,000 URLs; this covers the newest posts until it needs splitting.
const MAX_POSTS = 20_000;
// The API answers at most this many rows per request (supabase/config.toml, max_rows).
const PAGE = 1000;

/**
 * Public pages for search engines: listed posts, and blogs, of writers who allow search. Hidden
 * features' pages are left out.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createSupabasePublicClient();
  const on = await features();
  const posts = [];
  for (let from = 0; from < MAX_POSTS; from += PAGE) {
    const { data } = await supabase
      .from('posts')
      .select('slug, updated_at, author:profiles!posts_author_id_fkey!inner(handle, searchable)')
      .eq('author.searchable', true)
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, Math.min(from + PAGE, MAX_POSTS) - 1);
    posts.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }

  const { data: topics } = on.topics
    ? await supabase.from('topics').select('slug').order('position')
    : { data: [] };

  const blogs = new Map<string, string>();
  const entries: MetadataRoute.Sitemap = [];
  for (const post of posts) {
    const handle = post.author.handle;
    if (!blogs.has(handle)) blogs.set(handle, post.updated_at);
    entries.push({ url: absoluteUrl(postPath(handle, post.slug)), lastModified: post.updated_at });
  }

  return [
    { url: absoluteUrl('/'), changeFrequency: 'hourly' },
    { url: absoluteUrl('/about'), changeFrequency: 'monthly' },
    ...['/terms', '/privacy', '/rules', '/impressum'].map((path) => ({
      url: absoluteUrl(path),
      changeFrequency: 'yearly' as const,
    })),
    ...(on.explore ? [{ url: absoluteUrl('/explore'), changeFrequency: 'daily' as const }] : []),
    ...(topics ?? []).map((topic) => ({
      url: absoluteUrl(topicPath(topic.slug)),
      changeFrequency: 'daily' as const,
    })),
    ...[...blogs].map(([handle, updated]) => ({
      url: absoluteUrl(blogPath(handle)),
      lastModified: updated,
      changeFrequency: 'daily' as const,
    })),
    ...entries,
  ];
}
