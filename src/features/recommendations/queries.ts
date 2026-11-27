import 'server-only';

import { SUMMARY_COLUMNS, type SummaryRow, toSummaries } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import type { Profile } from '@features/profiles/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

// The database calls a recommendation a repost (the `reposts` table, the `repost` notification);
// the interface and the rest of the code say recommend.

/** How many people recommend a post, and whether the viewer is one of them. */
export async function getRecommendationState(
  supabase: ServerSupabase,
  postId: string,
  viewerId: string | null,
): Promise<{ count: number; recommended: boolean }> {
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
  return { count: count?.reposts ?? 0, recommended: (mine ?? 0) > 0 };
}

/** How many a blog's Recommended tab lists: the latest ones. */
export const RECOMMENDATIONS_SHOWN = 100;

/** What a blog's writer recommends, newest first, as cards carrying their note. */
export async function getBlogRecommendations(
  supabase: ServerSupabase,
  profile: Profile,
): Promise<PostSummary[]> {
  const { data: entries } = await supabase
    .from('reposts')
    .select('id, post_id, comment')
    .eq('user_id', profile.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(RECOMMENDATIONS_SHOWN);
  if (!entries || entries.length === 0) return [];
  const { data: rows } = await supabase
    .from('listed_posts')
    .select(SUMMARY_COLUMNS)
    .in(
      'id',
      entries.map((entry) => entry.post_id),
    )
    .returns<SummaryRow[]>();
  const posts = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  return entries.flatMap((entry) => {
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
