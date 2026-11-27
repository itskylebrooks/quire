'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import type { ActionResult } from '@shared/lib/action-result';
import { SECURE_COOKIES } from '@shared/lib/cookies';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient, clientWithViewer } from '@shared/lib/supabase/server';
import { fail } from '@i18n/fail';

import { INVITE_COOKIE, INVITE_DAYS, invitePath, isInviteToken } from './invite';
import { getInviterByToken } from './queries';
import { hashInviteToken, newInviteToken, openInviteToken, sealInviteToken } from './token';

export type InviteLink = { path: string; expiresAt: string; uses: number };

/** Your current link, or null when there is none that still works. */
export async function getInviteLink(): Promise<InviteLink | null> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return null;
  const { data } = await supabase.rpc('my_invite_link').maybeSingle();
  if (!data) return null;
  const token = openInviteToken(data.token_enc);
  return token ? { path: invitePath(token), expiresAt: data.expires_at, uses: data.uses } : null;
}

/** A fresh link for 7 days; the old one stops working. */
export async function newInviteLink(): Promise<ActionResult<{ link: InviteLink }>> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const token = newInviteToken();
  const sealed = sealInviteToken(token);
  if (!sealed) return await fail('tryAgain');
  const { data: expiresAt, error } = await supabase.rpc('set_invite_link', {
    p_hash: hashInviteToken(token),
    p_enc: sealed,
  });
  if (error || !expiresAt) return await fail(error?.code === '42501' ? 'suspended' : 'tryAgain');
  return { ok: true, link: { path: invitePath(token), expiresAt, uses: 0 } };
}

/**
 * "Join Quire" on an invite page: remember the link's token (through sign-in and its emailed
 * code, as long as the link lasts), then sign in. The welcome step checks the link again and
 * redeems it (chooseHandle), and they land on the inviter's blog.
 */
export async function joinByInvite(token: string): Promise<void> {
  const inviter = isInviteToken(token)
    ? await getInviterByToken(await createSupabaseServerClient(), token)
    : null;
  if (!inviter) redirect('/login');
  (await cookies()).set(INVITE_COOKIE, token, {
    path: '/',
    maxAge: 60 * 60 * 24 * INVITE_DAYS,
    httpOnly: true,
    sameSite: 'lax',
    secure: SECURE_COOKIES,
  });
  redirect(`/login?next=${encodeURIComponent(blogPath(inviter.handle))}`);
}
