'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fail, failHandle, failIssue } from '@i18n/fail';

import { INVITE_COOKIE, isInviteToken } from '@features/invites/invite';
import { hashInviteToken } from '@features/invites/token';
import { INVITE_ONLY, TERMS_VERSION } from '@features/legal/operator';
import { HandleSchema, type HandleStatus } from '@features/profiles/handle';
import { TOPIC_SLUG } from '@features/topics/types';
import type { ActionResult } from '@shared/lib/action-result';
import { feature } from '@shared/lib/features-server';
import { safeNextPath } from '@shared/lib/safe-next';
import { signedInClient } from '@shared/lib/supabase/server';

/** Live feedback while choosing a handle. */
export async function checkHandle(input: string): Promise<HandleStatus> {
  const parsed = HandleSchema.safeParse(input);
  if (!parsed.success) return 'invalid';
  const { supabase, userId } = await signedInClient();
  if (!userId) return 'invalid';
  const { data } = await supabase.rpc('handle_status', { p_handle: parsed.data });
  return (data as HandleStatus | null) ?? 'invalid';
}

const Choice = z.object({
  handle: HandleSchema,
  displayName: z.string().trim().min(1, 'nameRequired').max(80, 'nameTooLong'),
  // Optional: picked here only while Topics is on, or later on Explore and topic pages.
  topics: z.array(z.string().regex(TOPIC_SLUG)).max(30).default([]),
  searchable: z.boolean(),
  ageConfirmed: z.boolean().refine((yes) => yes, 'ageNeeded'),
});

/**
 * The first-sign-in step: a handle, a name, whether search engines may list the blog, and that
 * the person is at least 16 and accepts the Terms (one checkbox, both recorded), all required;
 * topics if they like. Then on to where they were going.
 */
export async function chooseHandle(
  input: z.input<typeof Choice>,
  next: string,
): Promise<ActionResult> {
  const parsed = Choice.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  // Not open to the public yet: only someone who came through a working invite link gets a
  // blog. The link is checked now, not when it was clicked: one that expired, was replaced or
  // was used up in between no longer counts.
  const jar = await cookies();
  const token = jar.get(INVITE_COOKIE)?.value;
  const hash = isInviteToken(token) ? hashInviteToken(token) : null;
  const invited = !!hash && !!(await supabase.rpc('invite_link_inviter', { p_hash: hash })).data;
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
  // Topics fill the Topics feed; failing to save them shouldn't block getting started.
  if (parsed.data.topics.length > 0 && (await feature('topics'))) {
    await supabase.from('topic_follows').upsert(
      parsed.data.topics.map((topic) => ({ user_id: userId, topic })),
      { onConflict: 'user_id,topic', ignoreDuplicates: true },
    );
  }
  // Joined through someone's invite link: count the join, record who invited, and ask them to
  // be friends (and follow them). A block, a suspension or a link used up a moment ago can
  // refuse it; getting started shouldn't wait on that.
  if (token) {
    jar.delete(INVITE_COOKIE);
    if (hash) await supabase.rpc('redeem_invite', { p_hash: hash });
  }
  redirect(safeNextPath(next));
}
