import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { joinByInvite } from '@features/invites/actions';
import { getInviterByToken } from '@features/invites/queries';
import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { getViewer } from '@features/profiles/viewer';
import { blogPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

type Props = { params: Promise<{ token: string }> };

/** Who invites, once per request: the page and its metadata both ask. */
const loadInviter = cache(async (token: string) =>
  getInviterByToken(await createSupabaseServerClient(), token),
);

const inviterOf = async (params: Props['params']) => loadInviter((await params).token);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const inviter = await inviterOf(params);
  const t = await getTranslations('Invite');
  if (!inviter) return { title: t('goneTitle'), robots: { index: false } };
  const name = profileName(inviter);
  return {
    title: t('pageTitle', { name }),
    description: t('pageText', { name }),
    robots: { index: false },
  };
}

/**
 * Someone's invite link (/invite/<token>): who invites, what joining does, and the way in. A
 * link that expired, was replaced or was used up says so. Signed in already, it's their blog,
 * where Add friend is.
 */
export default async function InvitePage({ params }: Props) {
  const { token } = await params;
  const inviter = await loadInviter(token);
  const t = await getTranslations('Invite');
  if (!inviter) {
    return (
      <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4 py-12">
        <div className="w-full max-w-[400px] text-center">
          <h1 className="display-heading text-[32px] leading-tight">{t('goneTitle')}</h1>
          <p className="mt-4 text-muted">{t('goneText')}</p>
          <p className="mt-6 text-sm">
            <Link href="/about" className="underline hover:text-ink">
              {t('about')}
            </Link>
          </p>
        </div>
      </main>
    );
  }
  if (await getViewer()) redirect(blogPath(inviter.handle));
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
        <form action={joinByInvite.bind(null, token)} className="mt-8">
          <button
            type="submit"
            className="w-full rounded-lg bg-accent-fill px-6 py-3 text-[15px] font-medium text-on-accent"
          >
            {t('join')}
          </button>
        </form>
        <p className="mt-6 text-sm">
          <Link href="/about" className="underline hover:text-ink">
            {t('about')}
          </Link>
        </p>
      </div>
    </main>
  );
}
