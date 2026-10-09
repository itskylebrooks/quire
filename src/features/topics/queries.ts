import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

import { TOPIC_SLUG, type Topic } from './types';

export type TopicWithStats = Topic & {
  followers: number;
  posts: number;
  /** Listed posts that went live in the last seven days. */
  postsThisWeek: number;
};

/** All topics in their editorial order, with public counts. */
export async function getTopics(supabase: ServerSupabase): Promise<TopicWithStats[]> {
  const { data } = await supabase
    .from('topic_stats')
    .select('slug, name, followers, posts, posts_this_week')
    .order('position');
  return (data ?? []).map((row) => ({
    slug: row.slug!,
    name: row.name!,
    followers: row.followers ?? 0,
    posts: row.posts ?? 0,
    postsThisWeek: row.posts_this_week ?? 0,
  }));
}

export async function getTopic(
  supabase: ServerSupabase,
  slug: string,
): Promise<TopicWithStats | null> {
  if (!TOPIC_SLUG.test(slug)) return null;
  const { data } = await supabase
    .from('topic_stats')
    .select('slug, name, followers, posts, posts_this_week')
    .eq('slug', slug)
    .maybeSingle();
  return data
    ? {
        slug: data.slug!,
        name: data.name!,
        followers: data.followers ?? 0,
        posts: data.posts ?? 0,
        postsThisWeek: data.posts_this_week ?? 0,
      }
    : null;
}

/** The topics the viewer follows (only ever their own). */
export async function getFollowedTopics(
  supabase: ServerSupabase,
  viewerId: string | null,
): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const { data } = await supabase.from('topic_follows').select('topic').eq('user_id', viewerId);
  return new Set((data ?? []).map((row) => row.topic));
}

/** Topics of each post, in the topics' editorial order. */
export async function getTopicsForPosts(
  supabase: ServerSupabase,
  postIds: string[],
): Promise<Map<string, Topic[]>> {
  const byPost = new Map<string, Topic[]>();
  if (postIds.length === 0) return byPost;
  const { data } = await supabase
    .from('post_topics')
    .select('post_id, topic, topics(name, position)')
    .in('post_id', postIds);
  const rows = (data ?? []).sort((a, b) => (a.topics?.position ?? 0) - (b.topics?.position ?? 0));
  for (const row of rows) {
    const list = byPost.get(row.post_id) ?? [];
    list.push({ slug: row.topic, name: row.topics?.name ?? row.topic });
    byPost.set(row.post_id, list);
  }
  return byPost;
}
