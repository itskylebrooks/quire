import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { isScope, verifyUnsubscribe } from '@features/email/tokens';
import { confirmUnsubscribe } from '@features/email/unsubscribe-actions';
import { getAdminClient } from '@shared/lib/supabase/admin';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Unsubscribe');
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Where an email's "Unsubscribe" link lands: say what stops, and ask before stopping it. */
export default async function UnsubscribePage({ searchParams }: Props) {
  const params = await searchParams;
  const [user, scope, token] = [first(params.u), first(params.s), first(params.t)];
  const t = await getTranslations('Unsubscribe');
  const valid = verifyUnsubscribe(user, scope, token) && isScope(scope) && scope !== 'confirm';

  let blogName: string | null = null;
  if (valid && scope.startsWith('blog:')) {
    const { data } = (await getAdminClient()
      ?.from('profiles')
      .select('handle, display_name')
      .eq('id', scope.slice(5))
      .maybeSingle()) ?? { data: null };
    blogName = data ? data.display_name || `@${data.handle}` : null;
  }
  const what = !valid
    ? ''
    : scope === 'digest'
      ? t('digest')
      : scope === 'posts'
        ? t('allPosts')
        : scope === 'activity'
          ? t('activity')
          : scope === 'sub'
            ? t('subscription')
            : t('blogPosts', { name: blogName ?? t('thisBlog') });

  return (
    <main className="mx-auto flex min-h-[calc(100vh-50px)] max-w-[460px] flex-col justify-center px-4 text-center">
      {!valid ? (
        <>
          <h1 className="display-heading text-[32px]">{t('badTitle')}</h1>
          <p className="mt-3 text-muted">{t('badText')}</p>
        </>
      ) : first(params.done) ? (
        <>
          <h1 className="display-heading text-[32px]">{t('doneTitle')}</h1>
          <p className="mt-3 text-muted">{t('doneText', { what })}</p>
        </>
      ) : (
        <form action={confirmUnsubscribe.bind(null, user!, scope, token!)}>
          <h1 className="display-heading text-[32px]">{t('title')}</h1>
          <p className="mt-3 text-muted">{t('text', { what })}</p>
          {first(params.failed) && (
            <p role="alert" className="mt-3 text-sm text-red-500">
              {t('failed')}
            </p>
          )}
          <button
            type="submit"
            className="mt-6 rounded-lg bg-ink px-5 py-2.5 font-medium text-canvas"
          >
            {t('confirm')}
          </button>
        </form>
      )}
      <p className="mt-8 text-sm">
        <Link href="/settings/notifications#email" className="text-muted hover:text-ink">
          {t('settings')}
        </Link>
      </p>
    </main>
  );
}
