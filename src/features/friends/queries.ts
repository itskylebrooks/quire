import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Which of these people are on the viewer's friends list. */
export async function friendIdsAmong(
  supabase: ServerSupabase,
  ownerId: string | null,
  ids: string[],
): Promise<Set<string>> {
  if (!ownerId || ids.length === 0) return new Set();
  const { data } = await supabase
    .from('friends')
    .select('friend_id')
    .eq('owner_id', ownerId)
    .in('friend_id', ids);
  return new Set((data ?? []).map((row) => row.friend_id));
}
