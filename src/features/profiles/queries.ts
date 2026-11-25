import 'server-only';

import type { ServerSupabase } from '@shared/lib/supabase/server';

import { PROFILE_COLUMNS } from './to-profile';

/** A profile with its page's settings, by handle; null when nobody has that handle. */
export async function getProfileByHandle(supabase: ServerSupabase, handle: string) {
  const { data } = await supabase
    .from('profiles')
    .select(`${PROFILE_COLUMNS}, links, show_sections, notify_new_posts, searchable, show_follows`)
    .eq('handle', handle)
    .maybeSingle();
  return data;
}
