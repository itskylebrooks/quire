import 'server-only';

import { isSuspended } from '@features/moderation/roles';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import { isInviteToken } from './invite';
import { hashInviteToken } from './token';

const COLUMNS = 'id, handle, display_name, bio, avatar_url, official';

/**
 * Someone who can invite: an account with its handle chosen, not suspended, and not Quire's own
 * (which takes no friend requests).
 */
export async function getInviter(
  supabase: ServerSupabase,
  by: { handle: string } | { id: string },
): Promise<Profile | null> {
  const query = supabase.from('profiles').select(COLUMNS);
  const { data } = await (
    'handle' in by ? query.eq('handle', by.handle) : query.eq('id', by.id)
  ).maybeSingle();
  if (!data || data.official || isPlaceholderHandle(data.handle)) return null;
  if (await isSuspended(data.id)) return null;
  return toProfile(data);
}

/** Who a link's token is from, if the link still works (the database decides). */
export async function getInviterByToken(
  supabase: ServerSupabase,
  token: unknown,
): Promise<Profile | null> {
  if (!isInviteToken(token)) return null;
  const { data: id } = await supabase.rpc('invite_link_inviter', {
    p_hash: hashInviteToken(token),
  });
  return id ? getInviter(supabase, { id }) : null;
}
