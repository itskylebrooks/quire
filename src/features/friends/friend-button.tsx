'use client';

import { Check, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { setFriend } from './actions';

/**
 * Add to friends, or take off. Only the writer sees it and nobody is told: being on the list
 * only means seeing their Friends posts.
 */
export function FriendButton({
  profileId,
  initiallyFriend,
  size = 'md',
  icon = false,
  ariaLabel,
}: {
  profileId: string;
  initiallyFriend: boolean;
  size?: 'sm' | 'md';
  /** Just the icon (the follow-back suggestion, at the side of a notification). */
  icon?: boolean;
  /** Names the person for screen readers, where several of these sit together. */
  ariaLabel?: string;
}) {
  const t = useTranslations('Friends');
  const [friend, setFriendState] = useState(initiallyFriend);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    const next = !friend;
    setFriendState(next);
    setError(null);
    startTransition(async () => {
      const result = await setFriend(profileId, next);
      if (!result.ok) {
        setFriendState(!next);
        setError(result.error);
      }
    });
  };
  if (icon) {
    return (
      <span className="relative inline-flex">
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          aria-pressed={friend}
          aria-label={ariaLabel ?? t('add')}
          title={friend ? t('removeTitle') : t('addTitle')}
          className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:opacity-60 ${
            friend
              ? 'border-accent/40 bg-accent/10 text-accent'
              : 'border-line bg-canvas text-muted hover:border-ink/60 hover:text-ink'
          }`}
        >
          {friend ? <Check size={16} aria-hidden /> : <UserPlus size={16} aria-hidden />}
        </button>
        {error && (
          <span
            role="alert"
            className="absolute right-0 top-full mt-1 whitespace-nowrap text-xs text-red-500"
          >
            {error}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={friend}
        aria-label={friend ? undefined : ariaLabel}
        title={friend ? t('removeTitle') : t('addTitle')}
        className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-60 ${
          size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3.5 py-2 text-sm'
        } ${friend ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line hover:border-ink/60'}`}
      >
        {friend ? <Check size={14} aria-hidden /> : <UserPlus size={14} aria-hidden />}
        {friend ? t('isFriend') : t('add')}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-red-500">
          {error}
        </span>
      )}
    </span>
  );
}
