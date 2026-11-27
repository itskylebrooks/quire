'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';

import { INVITE_COOKIE, isInviteToken } from '@features/invites/invite';
import { hashInviteToken } from '@features/invites/token';
import { getInviterByToken } from '@features/invites/queries';
import { INVITE_ONLY } from '@features/legal/operator';
import { fail } from '@i18n/fail';
import { DEFAULT_LOCALE, isLocale } from '@i18n/locales';
import type { ActionResult } from '@shared/lib/action-result';
import { withinRateLimit } from '@shared/lib/rate-limit';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' });
}

/** Invited sign-ups per network address per hour: plenty for people, little for a script. */
const CHECKS_PER_HOUR = 30;

/**
 * Before the sign-in form asks for a code. While Quire is invite-only, Supabase makes no accounts
 * itself (sign-ups are closed there): a code goes only to an address that already has an account,
 * which Supabase checks behind the bot check, refusing any other. Someone who came through a
 * working invite link gets their account made here first, and the join counts at once, with the
 * inviter recorded (claim_invite): a link admits 20 accounts, however they go on.
 *
 * Without an invite this says nothing about the address, so it can't be asked whether someone is
 * on Quire; the sign-in form says "invite-only" when Supabase refuses the code. With one, an
 * unknown address gets an account and an existing one passes, so the answer is the same. Open
 * sign-ups need both switches: INVITE_ONLY and Supabase's enable_signup.
 */
export async function prepareSignIn(email: string, locale: string): Promise<ActionResult> {
  if (!INVITE_ONLY) return { ok: true };
  const parsed = z.email().max(254).safeParse(email.trim());
  if (!parsed.success) return await fail('contactEmail');

  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  if (!isInviteToken(token)) return { ok: true };
  const inviter = await getInviterByToken(await createSupabaseServerClient(), token);
  if (!inviter) return { ok: true };

  if (!(await withinRateLimit('sign-in-check', CHECKS_PER_HOUR, 3_600_000)))
    return await fail('rateLimited');
  const admin = getAdminClient();
  // Without the service key nothing can be made; Supabase decides alone (a developer's machine).
  if (!admin) return { ok: true };

  const { data: exists, error } = await admin.rpc('account_exists', { p_email: parsed.data });
  if (error) return await fail('tryAgain');
  if (exists) return { ok: true };

  // Confirmed already: Supabase sends a code to an unconfirmed address only as a sign-up, which it
  // refuses while they're closed. Entering the code is what proves the address; until then it's
  // marked, and gone in a week if that never happens (forget_unconfirmed_accounts). The language
  // goes with it, so its first emails are already in it.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: parsed.data,
    email_confirm: true,
    app_metadata: { awaiting_code: true },
    user_metadata: { locale: isLocale(locale) ? locale : DEFAULT_LOCALE },
  });
  // Made in the meantime by another tab: it exists now (and that tab counted the join).
  if (createError)
    return createError.code === 'email_exists' ? { ok: true } : await fail('tryAgain');
  // The join counts now. A link used up a moment ago takes the account back.
  const { data: claimed } = await admin.rpc('claim_invite', {
    p_hash: hashInviteToken(token),
    p_user: created.user.id,
  });
  if (!claimed) {
    await admin.auth.admin.deleteUser(created.user.id);
    return await fail('inviteOnly');
  }
  return { ok: true };
}
