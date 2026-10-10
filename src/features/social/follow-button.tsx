'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { toggleFollow } from '@features/social/actions';
import { useLoginHref } from '@shared/lib/use-login-href';

type Props = {
  profileId: string;
  initiallyFollowing: boolean;
  signedIn: boolean;
  /** `row`: sized to its label beside other buttons (it never breaks inside the label). */
  size?: 'sm' | 'md' | 'row';
  /** Placement (e.g. flex-1 in a row of buttons). */
  className?: string;
};

export function FollowButton({
  profileId,
  initiallyFollowing,
  signedIn,
  size = 'md',
  className: extra = '',
}: Props) {
  const t = useTranslations('Follow');
  const [following, setFollowing] = useState(initiallyFollowing);
  const loginHref = useLoginHref();
  const [pending, startTransition] = useTransition();
  const sizing =
    size === 'sm'
      ? 'px-3 py-1.5 text-[13px]'
      : size === 'row'
        ? 'whitespace-nowrap px-3 py-2 text-sm'
        : 'px-6 py-2 text-sm';
  const look = following
    ? 'border-line text-muted hover:border-ink/70 hover:text-ink'
    : 'border-ink/70 hover:bg-ink hover:text-canvas';
  const className = `rounded-lg border text-center font-medium transition disabled:opacity-60 ${sizing} ${look} ${extra}`;

  if (!signedIn) {
    return (
      <Link href={loginHref} className={className}>
        {t('follow')}
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() =>
          startTransition(async () => {
            setFollowing((value) => !value); // Optimistic.
            const result = await toggleFollow(profileId);
            if (result.ok) setFollowing(result.following);
            else setFollowing((value) => !value);
          })
        }
      >
        {following ? t('following') : t('follow')}
      </button>
    </>
  );
}
