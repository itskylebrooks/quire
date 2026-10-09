import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

export const STAT_PERIODS = [7, 30, 90, 365] as const;
export type StatPeriod = (typeof STAT_PERIODS)[number];

export type DailyStat = { day: string; views: number; followers: number };

export type PostStat = {
  id: string;
  title: string;
  slug: string;
  liveAt: string | null;
  views: number;
  totalViews: number;
  reactions: number;
  comments: number;
  reposts: number;
};

export type ViewSource = 'direct' | 'quire' | 'search' | 'social' | 'email' | 'link';

export type WriterStats = {
  days: number;
  subscribers: number;
  sources: Partial<Record<ViewSource, number>>;
  views: number;
  viewsBefore: number;
  followers: number;
  newFollowers: number;
  newFollowersBefore: number;
  reactions: number;
  comments: number;
  reposts: number;
  daily: DailyStat[];
  posts: PostStat[];
};

type Raw = {
  days: number;
  subscribers: number;
  sources: Partial<Record<ViewSource, number>>;
  views: number;
  views_before: number;
  followers: number;
  new_followers: number;
  new_followers_before: number;
  reactions: number;
  comments: number;
  reposts: number;
  daily: DailyStat[] | null;
  posts: Array<{
    id: string;
    title: string;
    slug: string;
    live_at: string | null;
    views: number;
    total_views: number;
    reactions: number;
    comments: number;
    reposts: number;
  }>;
};

/** The signed-in writer's numbers for the last `days` days (the database checks who asks). */
export async function getWriterStats(
  supabase: ServerSupabase,
  days: StatPeriod,
  /** Periods and the daily chart start at midnight where the writer is. */
  timeZone = 'UTC',
): Promise<WriterStats | null> {
  const { data, error } = await supabase.rpc('writer_stats', {
    p_days: days,
    p_time_zone: timeZone,
  });
  if (error || !data) return null;
  const raw = data as unknown as Raw;
  return {
    days: raw.days,
    subscribers: raw.subscribers,
    sources: raw.sources ?? {},
    views: raw.views,
    viewsBefore: raw.views_before,
    followers: raw.followers,
    newFollowers: raw.new_followers,
    newFollowersBefore: raw.new_followers_before,
    reactions: raw.reactions,
    comments: raw.comments,
    reposts: raw.reposts,
    daily: raw.daily ?? [],
    posts: raw.posts.map((post) => ({
      id: post.id,
      title: post.title,
      slug: post.slug,
      liveAt: post.live_at,
      views: post.views,
      totalViews: post.total_views,
      reactions: post.reactions,
      comments: post.comments,
      reposts: post.reposts,
    })),
  };
}
