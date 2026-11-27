'use server';

import { redirect } from 'next/navigation';
import { fail } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { PRIVATE_BUCKET, PUBLIC_BUCKET } from '@shared/lib/media-path';
import { reportError } from '@shared/lib/report-error';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { listImagePaths } from './export';

/**
 * Delete the signed-in account for good. The person confirms by typing their handle. Database
 * rows go in one transaction (other people's replies stay, under "Deleted account"); uploaded
 * images are removed right after.
 */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const admin = getAdminClient();
  if (!admin) return await fail('deleteUnavailable');

  const { data: profile } = await admin
    .from('profiles')
    .select('handle')
    .eq('id', userId)
    .maybeSingle();
  const typed = typeof confirmation === 'string' ? confirmation.trim().replace(/^@/, '') : '';
  if (!profile || typed.toLowerCase() !== profile.handle.toLowerCase()) {
    return await fail('confirmHandle');
  }

  const buckets = [PUBLIC_BUCKET, PRIVATE_BUCKET] as const;
  const images = await Promise.all(
    buckets.map((bucket) => listImagePaths(admin, userId, bucket).catch(() => [])),
  );

  const { error } = await admin.rpc('delete_account', { p_user: userId });
  if (error) return await fail('accountDeleteFailed');

  for (const [index, bucket] of buckets.entries()) {
    const files = images[index]!;
    for (let i = 0; i < files.length; i += 100) {
      const { error: removeError } = await admin.storage
        .from(bucket)
        .remove(files.slice(i, i + 100).map((image) => image.path));
      // The account is gone; its files must go too, so a failure here is worth a look.
      if (removeError) {
        reportError('account-delete-images', removeError, { bucket, user: userId, from: i });
      }
    }
  }

  // Clear the session cookies (the user no longer exists, so this cannot fail meaningfully).
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  redirect('/');
}
