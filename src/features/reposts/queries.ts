import 'server-only';

import { SUMMARY_COLUMNS, type SummaryRow, toSummaries } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import type { Profile } from '@features/profiles/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

export async function getRepostState(
  supabase: ServerSupabase,
  postId: string,
  viewerId: string | null,
): Promise<{ count: number; reposted: boolean }> {
  const [{ data: count }, { count: mine }] = await Promise.all([
    supabase.from('repost_counts').select('reposts').eq('post_id', postId).maybeSingle(),
    viewerId
      ? supabase
          .from('reposts')
          .select('*', { count: 'exact', head: true })
          .eq('post_id', postId)
          .eq('user_id', viewerId)
      : Promise.resolve({ count: 0 }),
  ]);
  return { count: count?.reposts ?? 0, reposted: (mine ?? 0) > 0 };
}

export const REPOSTS_SHOWN = 100;

/** A blog's reposts, newest first, as cards that say who reposted them. */
export async function getBlogReposts(
  supabase: ServerSupabase,
  profile: Profile,
): Promise<PostSummary[]> {
  const { data: reposts } = await supabase
    .from('reposts')
    .select('id, post_id, comment')
    .eq('user_id', profile.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(REPOSTS_SHOWN);
  if (!reposts || reposts.length === 0) return [];
  const { data: rows } = await supabase
    .from('listed_posts')
    .select(SUMMARY_COLUMNS)
    .in(
      'id',
      reposts.map((entry) => entry.post_id),
    )
    .returns<SummaryRow[]>();
  const posts = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  return reposts.flatMap((entry) => {
    const post = posts.get(entry.post_id);
    return post
      ? [
          {
            ...post,
            feedKey: `r${entry.id}`,
            recommended: {
              by: [profile],
              count: 1,
              note: entry.comment ? { by: profile, text: entry.comment } : null,
            },
          },
        ]
      : [];
  });
}

export async function countReposts(supabase: ServerSupabase, profileId: string): Promise<number> {
  const { count } = await supabase
    .from('reposts')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', profileId);
  return count ?? 0;
}
