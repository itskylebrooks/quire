'use client';

import { Mail, MailX } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { setBlogEmails } from '@features/email/actions';
import { toggleFollow } from '@features/social/actions';
import { useLoginHref } from '@shared/lib/use-login-href';

type Props = {
  profileId: string;
  initiallyFollowing: boolean;
  signedIn: boolean;
  size?: 'sm' | 'md';
  /** Offer to switch this blog's new-post emails (when the viewer gets new-post emails at all). */
  email?: { muted: boolean } | null;
};

export function FollowButton({
  profileId,
  initiallyFollowing,
  signedIn,
  size = 'md',
  email = null,
}: Props) {
  const t = useTranslations('Follow');
  const [following, setFollowing] = useState(initiallyFollowing);
  const [muted, setMuted] = useState(email?.muted ?? false);
  const loginHref = useLoginHref();
  const [pending, startTransition] = useTransition();
  const sizing = size === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-6 py-2 text-sm';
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
      {email && following && (
        <button
          type="button"
          disabled={pending}
          aria-pressed={!muted}
          aria-label={t('emailLabel')}
          title={muted ? t('emailOff') : t('emailOn')}
          onClick={() =>
            startTransition(async () => {
              setMuted(!muted); // Optimistic.
              const result = await setBlogEmails(profileId, muted);
              setMuted(result.ok ? result.muted : muted);
            })
          }
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors disabled:opacity-60 ${
            muted ? 'border-line text-muted hover:text-ink' : 'border-accent/60 text-accent'
          }`}
        >
          {muted ? <MailX size={16} aria-hidden /> : <Mail size={16} aria-hidden />}
        </button>
      )}
    </>
  );
}
