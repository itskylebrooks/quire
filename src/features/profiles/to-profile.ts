import type { Tables } from '@shared/lib/supabase/database.types';

import type { Profile } from './types';

/** The columns a `Profile` is made from: what to select wherever a person is shown. */
export const PROFILE_COLUMNS = 'id, handle, display_name, bio, avatar_url, official';

export type ProfileRow = Pick<
  Tables<'profiles'>,
  'id' | 'handle' | 'display_name' | 'bio' | 'avatar_url'
> &
  Partial<Pick<Tables<'profiles'>, 'official'>>;

export const toProfile = (row: ProfileRow): Profile => ({
  id: row.id,
  handle: row.handle,
  displayName: row.display_name,
  bio: row.bio,
  avatarUrl: row.avatar_url,
  ...(row.official ? { official: true } : {}),
});
