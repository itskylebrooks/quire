'use server';

import { cookies } from 'next/headers';

import { SECURE_COOKIES } from '@shared/lib/cookies';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { LOCALE_COOKIE, isLocale } from './locales';

/** Switch the interface language on this browser, and for a signed-in person's account. */
export async function setLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: SECURE_COOKIES,
  });
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return;
  await Promise.all([
    supabase.from('account_settings').update({ locale }).eq('user_id', userId),
    // Supabase Auth's own emails (sign-in codes) read it from the account's metadata.
    supabase.auth.updateUser({ data: { locale } }),
  ]);
}
