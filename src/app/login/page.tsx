import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { getAuthProviders } from '@features/auth/providers';
import { INVITE_ONLY } from '@features/legal/operator';
import { SignInForm } from '@features/auth/sign-in-form';
import { getViewerId } from '@shared/lib/supabase/server';
import { safeNextPath } from '@shared/lib/safe-next';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('SignIn');
  return { title: t('metaTitle') };
}

type Props = { searchParams: Promise<{ next?: string | string[]; error?: string | string[] }> };

export default async function LoginPage({ searchParams }: Props) {
  const [{ next, error }, providers, t, tLegal, viewerId] = await Promise.all([
    searchParams,
    getAuthProviders(),
    getTranslations('SignIn'),
    getTranslations('Legal'),
    getViewerId(),
  ]);
  // Already signed in: carry on to where they were going.
  if (viewerId) redirect(safeNextPath(next));
  return (
    <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4">
      <div className="w-full max-w-[340px]">
        <h1 className="display-heading mb-2 text-center text-[32px]">{t('title')}</h1>
        <p className="mb-6 text-center text-sm text-muted">{t('subtitle')}</p>
        {error === 'oauth' && (
          <p role="alert" className="mb-4 text-center text-sm text-danger error-mark">
            {t('oauthFailed')}
          </p>
        )}
        {INVITE_ONLY && (
          <p
            role="note"
            className="mb-6 rounded-xl border border-line px-4 py-3 text-sm text-muted"
          >
            {t('inviteOnly')}
          </p>
        )}
        <SignInForm next={safeNextPath(next)} providers={providers} />
        <p className="mt-6 text-center text-xs leading-relaxed text-muted">
          {tLegal.rich('agree', {
            terms: (chunks) => (
              <Link href="/terms" className="underline hover:text-ink">
                {chunks}
              </Link>
            ),
            rules: (chunks) => (
              <Link href="/rules" className="underline hover:text-ink">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/privacy" className="underline hover:text-ink">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    </main>
  );
}
