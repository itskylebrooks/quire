import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { INVITE_COOKIE } from '@features/invites/invite';
import { getInviterByToken } from '@features/invites/queries';
import { INVITE_ONLY } from '@features/legal/operator';
import { InviteOnlyNotice } from '@features/onboarding/invite-only-notice';
import { WelcomeForm } from '@features/onboarding/welcome-form';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { profileName } from '@features/profiles/types';
import { getViewer } from '@features/profiles/viewer';
import { feature } from '@shared/lib/features-server';
import { safeNextPath } from '@shared/lib/safe-next';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Welcome');
  return { title: t('metaTitle'), robots: { index: false } };
}

type Props = { searchParams: Promise<{ next?: string | string[] }> };

/**
 * Right after signing in: people still on their sign-up placeholder handle pick a real one.
 * Everyone else passes straight through to where they were going.
 */
export default async function WelcomePage({ searchParams }: Props) {
  const next = safeNextPath((await searchParams).next);
  const t = await getTranslations('Welcome');
  const viewer = await getViewer();
  if (!viewer)
    redirect(`/login?next=${encodeURIComponent(`/welcome?next=${encodeURIComponent(next)}`)}`);
  if (!isPlaceholderHandle(viewer.handle)) redirect(next);
  // Topics to pick from, while the feature is on (and optional even then).
  const { data: topics } = (await feature('topics'))
    ? await (
        await createSupabaseServerClient()
      )
        .from('topics')
        .select('slug, name')
        .order('position')
    : { data: [] };
  // Came through someone's invite link: the step says a request to them will go. The link is
  // checked again here: one that expired or was replaced since "Join Quire" no longer counts.
  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  const inviter = await getInviterByToken(await createSupabaseServerClient(), token);
  // Not open to the public yet: without an invite there is nothing to fill in.
  if (INVITE_ONLY && !inviter) return <InviteOnlyNotice />;

  return (
    <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <h1 className="display-heading mb-2 text-center text-[32px]">{t('title')}</h1>
        <p className="mb-8 text-center text-sm text-muted">{t('subtitle')}</p>
        <WelcomeForm
          next={next.startsWith('/welcome') ? '/' : next}
          initialName={viewer.displayName ?? ''}
          topics={topics ?? []}
          inviter={inviter ? profileName(inviter) : null}
        />
      </div>
    </main>
  );
}
