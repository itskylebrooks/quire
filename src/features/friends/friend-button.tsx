'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { FriendState } from './queries';
import { friendLooks, useFriend } from './use-friend';

/**
 * Accept and Decline for a friend request, as small text buttons under its line in the bell.
 * Once accepted there's nothing to press: the entry says you're friends (`onChange`), and
 * removing a friend is done on their blog, never one tap away in a list. Declined, the entry
 * goes (quietly: they aren't told).
 */
export function FriendButton({
  profileId,
  initial,
  name,
  onChange,
}: {
  profileId: string;
  initial: FriendState;
  /** The other person, for screen readers: several requests can sit together. */
  name: string;
  onChange?: (state: FriendState) => void;
}) {
  const t = useTranslations('Friends');
  const { state, error, pending, accept, withdraw } = useFriend(profileId, initial, onChange);
  if (state !== 'received') return null;
  const sizing = 'px-3 py-1 text-[13px]';
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={accept}
          disabled={pending}
          aria-label={t('acceptFor', { name })}
          className={`${friendLooks.primary} ${sizing}`}
        >
          <Check size={14} aria-hidden /> {t('accept')}
        </button>
        <button
          type="button"
          onClick={withdraw}
          disabled={pending}
          aria-label={t('declineFor', { name })}
          className={`${friendLooks.quiet} ${sizing}`}
        >
          {t('decline')}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-danger error-mark">{error}</p>}
    </div>
  );
}
