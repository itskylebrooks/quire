'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fail, failHandle, failIssue } from '@i18n/fail';

import { INVITE_COOKIE, isInviteToken } from '@features/invites/invite';
import { hashInviteToken } from '@features/invites/token';
import { INVITE_ONLY, TERMS_VERSION } from '@features/legal/operator';
import { HandleSchema, type HandleStatus } from '@features/profiles/handle';
import type { ActionResult } from '@shared/lib/action-result';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { welcomeStepPath } from './steps';

/** Live feedback while choosing a handle. */
export async function checkHandle(input: string): Promise<HandleStatus> {
  const parsed = HandleSchema.safeParse(input);
  if (!parsed.success) return 'invalid';
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return 'invalid';
  const { data } = await supabase.rpc('handle_status', { p_handle: parsed.data });
  return (data as HandleStatus | null) ?? 'invalid';
}

const Choice = z.object({
  handle: HandleSchema,
  displayName: z.string().trim().min(1, 'nameRequired').max(80, 'nameTooLong'),
  searchable: z.boolean(),
  ageConfirmed: z.boolean().refine((yes) => yes, 'ageNeeded'),
});

/**
 * The first-sign-in step: a handle, a name, whether search engines may list the page, and that
 * the person is at least 16 and accepts the Terms (one checkbox, both recorded), all required.
 * Then the optional steps: their own invite link (which needs the handle), then topics while
 * Topics is on, and on to where they were going.
 */
/** Whether this account's invite was counted when it was made (who invited is the server's). */
async function invitedAlready(userId: string): Promise<boolean> {
  const { data } =
    (await getAdminClient()
      ?.from('profiles')
      .select('invited_by')
      .eq('id', userId)
      .maybeSingle()) ?? {};
  return !!data?.invited_by;
}

export async function chooseHandle(
  input: z.input<typeof Choice>,
  next: string,
): Promise<ActionResult> {
  const parsed = Choice.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  // Not open to the public yet: only someone who came through a working invite link gets a
  // blog. An account made through one has its join counted already (prepareSignIn), so it may go
  // on even if the link was used up since; any other needs the link to work now.
  const jar = await cookies();
  const token = jar.get(INVITE_COOKIE)?.value;
  const hash = isInviteToken(token) ? hashInviteToken(token) : null;
  const invited =
    (await invitedAlready(userId)) ||
    (!!hash && !!(await supabase.rpc('invite_link_inviter', { p_hash: hash })).data);
  if (INVITE_ONLY && !invited) return await fail('inviteOnly');
  const { error } = await supabase
    .from('profiles')
    // An empty name leaves any existing one alone.
    .update({
      handle: parsed.data.handle,
      display_name: parsed.data.displayName,
      searchable: parsed.data.searchable,
      // The database stamps the times (guard_age_confirmed, guard_terms_accepted).
      age_confirmed_at: new Date().toISOString(),
      terms_version: TERMS_VERSION,
    })
    .eq('id', userId);
  if (error) return failHandle(error, 'saveTryAgain');
  // Joined through someone's invite link: count the join, record who invited, and ask them to
  // be friends (and follow them). A block, a suspension or a link used up a moment ago can
  // refuse it; getting started shouldn't wait on that.
  if (token) {
    jar.delete(INVITE_COOKIE);
    if (hash) await supabase.rpc('redeem_invite', { p_hash: hash });
  }
  redirect(welcomeStepPath('invite', next));
}
