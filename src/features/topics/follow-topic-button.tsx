'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { useLoginHref } from '@shared/lib/use-login-href';

import { setTopicFollow } from './actions';

type Props = { slug: string; initiallyFollowing: boolean; signedIn: boolean; size?: 'sm' | 'md' };

export function FollowTopicButton({ slug, initiallyFollowing, signedIn, size = 'md' }: Props) {
  const t = useTranslations('Follow');
  const [following, setFollowing] = useState(initiallyFollowing);
  const [pending, startTransition] = useTransition();
  const loginHref = useLoginHref();
  const sizing = size === 'sm' ? 'px-3 py-1 text-[13px]' : 'px-5 py-2 text-sm';
  const look = following
    ? 'border-line text-muted hover:border-ink/70 hover:text-ink'
    : 'border-ink/70 hover:bg-ink hover:text-canvas';
  const className = `rounded-lg border font-medium transition disabled:opacity-60 ${sizing} ${look}`;

  if (!signedIn) {
    return (
      <Link href={loginHref} className={className}>
        {t('follow')}
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={following}
      className={className}
      onClick={() =>
        startTransition(async () => {
          const next = !following;
          setFollowing(next); // Optimistic.
          const result = await setTopicFollow(slug, next);
          setFollowing(result.ok ? result.following : !next);
        })
      }
    >
      {following ? t('following') : t('follow')}
    </button>
  );
}
