import 'server-only';

import { getAdminClient } from '@shared/lib/supabase/admin';

import type { UnsubscribeScope } from './tokens';

/** An email-only subscriber clicked the link in their confirmation email. */
export async function confirmSubscriber(
  id: string,
): Promise<{ handle: string; name: string } | null> {
  const admin = getAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from('email_subscribers')
    .update({ confirmed_at: new Date().toISOString() })
    .eq('id', id)
    .select('author:profiles!email_subscribers_author_id_fkey(handle, display_name)')
    .maybeSingle();
  const author = data?.author;
  return author
    ? { handle: author.handle, name: author.display_name || `@${author.handle}` }
    : null;
}

/** Turn off what an (already verified) unsubscribe link names. */
export async function applyUnsubscribe(user: string, scope: UnsubscribeScope): Promise<boolean> {
  const admin = getAdminClient();
  if (!admin) return false;
  if (scope === 'confirm') return false; // Confirming is the opposite; see confirmSubscriber.
  if (scope === 'sub') {
    const { error } = await admin.from('email_subscribers').delete().eq('id', user);
    return !error;
  }
  if (scope.startsWith('blog:')) {
    const { error } = await admin
      .from('email_muted_blogs')
      .upsert(
        { user_id: user, author_id: scope.slice(5) },
        { onConflict: 'user_id,author_id', ignoreDuplicates: true },
      );
    return !error;
  }
  const { error } = await admin
    .from('account_settings')
    .update(
      scope === 'posts'
        ? { email_new_posts: false }
        : scope === 'activity'
          ? { email_activity: false, email_mentions: false }
          : { digest_following: false, digest_trending: false },
    )
    .eq('user_id', user);
  return !error;
}
