import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { INVITE_COOKIE } from '@features/invites/invite';
import { getInviterByToken } from '@features/invites/queries';
import { INVITE_ONLY } from '@features/legal/operator';
import { InviteOnlyNotice } from '@features/onboarding/invite-only-notice';
import { welcomeStepPath } from '@features/onboarding/steps';
import { WelcomeForm } from '@features/onboarding/welcome-form';
import { WelcomeInvite, WelcomeTopics } from '@features/onboarding/welcome-steps';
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

type Props = { searchParams: Promise<{ next?: string | string[]; step?: string | string[] }> };

/** The welcome's column, centered on the page. */
function Column({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">{children}</div>
    </main>
  );
}

/**
 * Right after signing in: people still on their sign-up placeholder handle pick a real one and
 * a name. Then two optional steps, each its own address: their invite link, and topics while
 * that feature is on. Everyone else passes straight through to where they were going.
 */
export default async function WelcomePage({ searchParams }: Props) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  // Where the welcome ends: never back in it.
  const done = next.startsWith('/welcome') ? '/' : next;
  const t = await getTranslations('Welcome');
  const viewer = await getViewer();
  if (!viewer)
    redirect(`/login?next=${encodeURIComponent(`/welcome?next=${encodeURIComponent(next)}`)}`);
  if (!isPlaceholderHandle(viewer.handle)) {
    // Topics to pick from, while the feature is on.
    const { data: topics } = (await feature('topics'))
      ? await (
          await createSupabaseServerClient()
        )
          .from('topics')
          .select('slug, name')
          .order('position')
      : { data: [] };
    const hasTopics = !!topics && topics.length > 0;
    if (params.step === 'invite')
      return (
        <Column>
          <WelcomeInvite after={hasTopics ? welcomeStepPath('topics', done) : done} />
        </Column>
      );
    if (params.step === 'topics' && hasTopics)
      return (
        <Column>
          <WelcomeTopics topics={topics} next={done} />
        </Column>
      );
    redirect(done);
  }
  // Came through someone's invite link: the step says a request to them will go. The link is
  // checked again here: one that expired or was replaced since "Join Quire" no longer counts.
  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  const inviter = await getInviterByToken(await createSupabaseServerClient(), token);
  // Not open to the public yet: without an invite there is nothing to fill in.
  if (INVITE_ONLY && !inviter) return <InviteOnlyNotice />;

  return (
    <Column>
      <h1 className="display-heading mb-2 text-center text-[32px]">{t('title')}</h1>
      <p className="mb-8 text-center text-sm text-muted">{t('subtitle')}</p>
      <WelcomeForm
        next={done}
        initialName={viewer.displayName ?? ''}
        inviter={inviter ? profileName(inviter) : null}
      />
    </Column>
  );
}
