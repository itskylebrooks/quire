import { getLocale, getTranslations } from 'next-intl/server';

import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';

import { OPERATOR, TERMS_VERSION } from './operator';
import { TermsUpdateBar } from './terms-update-bar';

/**
 * Shown on every page to an account that accepted an earlier version of the Terms (or none):
 * what changed is a tap away, and accepting is an act, not silence. Nothing is blocked
 * meanwhile; whether it should be is the lawyer's call (docs/deploying.md §8).
 */
export async function TermsUpdateNotice() {
  const viewerId = await getViewerId();
  if (!viewerId) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('profiles')
    .select('terms_version')
    .eq('id', viewerId)
    .maybeSingle();
  if (!data || data.terms_version === TERMS_VERSION) return null;
  const [t, locale] = await Promise.all([getTranslations('TermsUpdate'), getLocale()]);
  // Always the full date: "applies from today" reads oddly once it's tomorrow.
  const effective = new Date(OPERATOR.effective).toLocaleDateString(locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  return (
    <TermsUpdateBar
      title={t('title')}
      text={t('text', { date: effective })}
      read={t('read')}
      accept={t('accept')}
      accepting={t('accepting')}
    />
  );
}
