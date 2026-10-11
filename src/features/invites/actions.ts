'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { SECURE_COOKIES } from '@shared/lib/cookies';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { INVITE_COOKIE } from './invite';
import { getInviter } from './queries';

/**
 * "Join Quire" on an invite page: remember who invited (through sign-in and its emailed code, a
 * week at most), then sign in. The request to be friends goes once the new account is set up
 * (chooseHandle), and they land on the inviter's blog.
 */
export async function joinByInvite(handle: string): Promise<void> {
  const inviter = await getInviter(await createSupabaseServerClient(), { handle: String(handle) });
  if (!inviter) redirect('/login');
  (await cookies()).set(INVITE_COOKIE, inviter.id, {
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
    httpOnly: true,
    sameSite: 'lax',
    secure: SECURE_COOKIES,
  });
  redirect(`/login?next=${encodeURIComponent(blogPath(inviter.handle))}`);
}
