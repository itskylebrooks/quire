import 'server-only';

import { cache } from 'react';

import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

/** Whether the signed-in user is a moderator. Cached per request. */
export const isModerator = cache(async (): Promise<boolean> => {
  if (!(await getViewerId())) return false;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc('is_moderator');
  return data === true;
});

export type Suspension = { until: string | null; reason: string; rule: string };

/** The signed-in user's own suspension, if one is in force. Cached per request. */
export const getOwnSuspension = cache(async (): Promise<Suspension | null> => {
  const viewerId = await getViewerId();
  if (!viewerId) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('suspensions')
    .select('until, reason, rule')
    .eq('profile_id', viewerId)
    .maybeSingle();
  if (!data || (data.until && Date.parse(data.until) <= Date.now())) return null;
  return { until: data.until, reason: data.reason, rule: data.rule };
});

/** Whether a blog's owner is suspended (shown on their blog). */
export async function isSuspended(profileId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc('is_suspended', { p_user: profileId });
  return data === true;
}

/** Open reports waiting, for the moderator's menu badge. */
export async function countOpenReports(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from('reports')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'open');
  return count ?? 0;
}
