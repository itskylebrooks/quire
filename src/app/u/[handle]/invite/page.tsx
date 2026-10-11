import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { joinByInvite } from '@features/invites/actions';
import { getInviter } from '@features/invites/queries';
import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { getViewer } from '@features/profiles/viewer';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

type Props = { params: Promise<{ handle: string }> };

/** Who invites, once per request: the page and its metadata both ask. */
const loadInviter = cache(async (handle: string) =>
  getInviter(await createSupabaseServerClient(), { handle }),
);

const inviterOf = async (params: Props['params']) => loadInviter((await params).handle);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const inviter = await inviterOf(params);
  if (!inviter) return {};
  const t = await getTranslations('Invite');
  const name = profileName(inviter);
  return {
    title: t('pageTitle', { name }),
    description: t('pageText', { name }),
    robots: { index: false },
  };
}

/**
 * Someone's invite link (/@you/invite): who invites, what joining does, and the way in. Signed in
 * already, it's their blog, where Add friend is.
 */
export default async function InvitePage({ params }: Props) {
  const inviter = await inviterOf(params);
  if (!inviter) notFound();
  if (await getViewer()) redirect(blogPath(inviter.handle));
  const t = await getTranslations('Invite');
  const name = profileName(inviter);
  return (
    <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px] text-center">
        <div className="flex justify-center">
          <Avatar profile={inviter} size={72} />
        </div>
        <h1 className="display-heading mt-5 text-[32px] leading-tight">
          {t('pageTitle', { name })}
        </h1>
        <p className="mt-4 text-muted">{t('pageLead')}</p>
        <p className="mt-3 text-[15px] leading-relaxed">{t('pageText', { name })}</p>
        <form action={joinByInvite.bind(null, inviter.handle)} className="mt-8">
          <button
            type="submit"
            className="w-full rounded-lg bg-accent-fill px-6 py-3 text-[15px] font-medium text-on-accent"
          >
            {t('join')}
          </button>
        </form>
        <Link href="/about" className="mt-4 inline-block text-sm text-muted hover:text-ink">
          {t('about')}
        </Link>
      </div>
    </main>
  );
}
