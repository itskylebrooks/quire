import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { verifyUnsubscribe } from '@features/email/tokens';
import { confirmSubscriber } from '@features/email/unsubscribe';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Subscribe');
  return { title: t('confirmedTitle'), robots: { index: false, follow: false } };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Where the confirmation email's button lands: the address is now subscribed. */
export default async function ConfirmPage({ searchParams }: Props) {
  const params = await searchParams;
  const [id, scope, token] = [first(params.u), first(params.s), first(params.t)];
  const t = await getTranslations('Subscribe');
  const blog =
    scope === 'confirm' && verifyUnsubscribe(id, scope, token)
      ? await confirmSubscriber(id!)
      : null;
  return (
    <main className="mx-auto flex min-h-[calc(100vh-50px)] max-w-[460px] flex-col justify-center px-4 text-center">
      <h1 className="display-heading text-[32px]">{blog ? t('confirmedTitle') : t('badTitle')}</h1>
      <p className="mt-3 text-muted">
        {blog ? t('confirmedText', { blog: blog.name }) : t('badText')}
      </p>
      {blog && (
        <p className="mt-8">
          <Link
            href={`/@${blog.handle}`}
            className="rounded-lg bg-ink px-5 py-2.5 font-medium text-canvas"
          >
            {t('toBlog')}
          </Link>
        </p>
      )}
    </main>
  );
}
