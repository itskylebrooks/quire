'use server';

import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { fail } from '@i18n/fail';

import { TERMS_VERSION } from './operator';

/**
 * Accept the current Terms: the profile records the version, and the database stamps when. The
 * welcome step does the same for new accounts; this is for everyone else after the Terms change.
 */
export async function acceptTerms(): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('profiles')
    .update({ terms_version: TERMS_VERSION })
    .eq('id', userId);
  if (error) return await fail('saveTryAgain');
  revalidatePath('/', 'layout');
  return { ok: true };
}
