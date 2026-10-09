import 'server-only';

import { cache } from 'react';

import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';

import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

/** The signed-in user's profile, or null. Cached per request. */
export const getViewer = cache(async (): Promise<Profile | null> => {
  const viewerId = await getViewerId();
  if (!viewerId) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('profiles')
    .select('id, handle, display_name, bio, avatar_url')
    .eq('id', viewerId)
    .maybeSingle();
  return data ? toProfile(data) : null;
});
