import 'server-only';

import type { ReactionSummary } from '@features/posts/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import { summarizeReactions } from './summary';

export async function getReactions(
  supabase: ServerSupabase,
  postId: string,
  viewerId: string | null,
): Promise<ReactionSummary[]> {
  const [{ data: counts }, { data: mine }] = await Promise.all([
    supabase.from('reaction_counts').select('emoji, count').eq('post_id', postId),
    viewerId
      ? supabase.from('reactions').select('emoji').eq('post_id', postId).eq('user_id', viewerId)
      : Promise.resolve({ data: [] as Array<{ emoji: string }> }),
  ]);
  return summarizeReactions(
    (counts ?? []).map((row) => ({ emoji: row.emoji!, count: row.count ?? 0 })),
    new Set((mine ?? []).map((row) => row.emoji)),
  );
}
