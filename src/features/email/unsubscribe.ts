import 'server-only';

import { getAdminClient } from '@shared/lib/supabase/admin';

import type { UnsubscribeScope } from './tokens';

/** Turn off what an (already verified) unsubscribe link names. */
export async function applyUnsubscribe(user: string, scope: UnsubscribeScope): Promise<boolean> {
  const admin = getAdminClient();
  if (!admin) return false;
  const { error } = await admin
    .from('account_settings')
    .update(
      scope === 'posts'
        ? { email_new_posts: false }
        : scope === 'activity'
          ? { email_activity: false, email_mentions: false }
          : scope === 'messages'
            ? { email_messages: false }
            : { digest_following: false, digest_trending: false },
    )
    .eq('user_id', user);
  return !error;
}
