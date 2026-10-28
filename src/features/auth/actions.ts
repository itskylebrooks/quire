'use server';

import { cookies } from 'next/headers';
import { z } from 'zod';

import { INVITE_COOKIE } from '@features/invites/invite';
import { getInviterByToken } from '@features/invites/queries';
import { INVITE_ONLY } from '@features/legal/operator';
import { fail } from '@i18n/fail';
import { DEFAULT_LOCALE, isLocale } from '@i18n/locales';
import type { ActionResult } from '@shared/lib/action-result';
import { allow } from '@shared/lib/rate-limit';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' });
}

/** Address checks per network address per hour: plenty for people, little for a script. */
const CHECKS_PER_HOUR = 30;

/**
 * Before the sign-in form asks for a code: whether this address may have one. While Quire is
 * invite-only, Supabase makes no accounts itself (sign-ups are closed there), so a code goes only
 * to an address that already has an account, or to someone who came through a working invite
 * link, whose account is made here first. Anyone else is told Quire is invite-only, and nothing is
 * created or emailed. Open sign-ups need both switches: INVITE_ONLY and Supabase's enable_signup.
 */
export async function prepareSignIn(email: string, locale: string): Promise<ActionResult> {
  if (!INVITE_ONLY) return { ok: true };
  const parsed = z.email().max(254).safeParse(email.trim());
  if (!parsed.success) return await fail('contactEmail');
  if (!(await allow('sign-in-check', CHECKS_PER_HOUR, 3_600_000))) return await fail('rateLimited');
  const admin = getAdminClient();
  // Without the service key nothing can be checked; Supabase decides alone (a developer's machine).
  if (!admin) return { ok: true };

  const { data: exists, error } = await admin.rpc('account_exists', { p_email: parsed.data });
  if (error) return await fail('tryAgain');
  if (exists) return { ok: true };

  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  const inviter = await getInviterByToken(await createSupabaseServerClient(), token);
  if (!inviter) return await fail('inviteOnly');

  // Confirmed already: Supabase sends a code to an unconfirmed address only as a sign-up, which it
  // refuses while they're closed. Entering the code is what proves the address; until then it's
  // marked, and gone in a week if that never happens (forget_unconfirmed_accounts). The language
  // goes with it, so its first emails are already in it.
  const { error: createError } = await admin.auth.admin.createUser({
    email: parsed.data,
    email_confirm: true,
    app_metadata: { awaiting_code: true },
    user_metadata: { locale: isLocale(locale) ? locale : DEFAULT_LOCALE },
  });
  // Made in the meantime by another tab: it exists now, which is all that's needed.
  if (createError && createError.code !== 'email_exists') return await fail('tryAgain');
  return { ok: true };
}
