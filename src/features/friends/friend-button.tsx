'use client';

import { Check, Clock, UserPlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  acceptFriendRequest,
  removeFriend,
  sendFriendRequest,
  withdrawFriendRequest,
} from './actions';
import type { FriendState } from './queries';

/**
 * Where you stand with someone, as a button: Add to friends (sends a request, which also follows
 * them); Request sent (press to take it back); Accept and Decline when they asked you; Remove
 * from friends once you are. Friends are mutual, so friends see each other's Friends posts.
 */
export function FriendButton({
  profileId,
  initial,
  size = 'md',
  icon = false,
  ariaLabel,
  onChange,
}: {
  profileId: string;
  initial: FriendState;
  size?: 'sm' | 'md';
  /** Just icons (beside a notification). */
  icon?: boolean;
  /** Names the person for screen readers, where several of these sit together. */
  ariaLabel?: string;
  onChange?: (state: FriendState) => void;
}) {
  const t = useTranslations('Friends');
  const [state, setState] = useState<FriendState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const go = (next: FriendState, run: () => Promise<{ ok: boolean; error?: string }>) => {
    const before = state;
    setState(next);
    setError(null);
    onChange?.(next);
    startTransition(async () => {
      const result = await run();
      if (!result.ok) {
        setState(before);
        onChange?.(before);
        setError(result.error ?? null);
        return;
      }
      // Asking follows them, and becoming friends opens their Friends posts: what's around the
      // button (Follow, the counts, the posts) catches up once the action is done.
      router.refresh();
    });
  };
  const send = () =>
    go('sent', async () => {
      const result = await sendFriendRequest(profileId);
      // Asking someone who'd asked you is a yes.
      if (result.ok && result.state === 'friends') {
        setState('friends');
        onChange?.('friends');
      }
      return result;
    });
  const accept = () => go('friends', () => acceptFriendRequest(profileId));
  const withdraw = () => go('none', () => withdrawFriendRequest(profileId));
  const remove = () => go('none', () => removeFriend(profileId));

  const sizing = size === 'sm' ? 'px-2.5 py-1 text-[13px]' : 'px-3.5 py-2 text-sm';
  const plain = `inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-60 ${sizing}`;
  const quiet = `${plain} border-line hover:border-ink/60`;
  const marked = `${plain} border-accent/40 bg-accent/10 text-accent`;
  const round =
    'flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:opacity-60';

  let buttons;
  if (state === 'received') {
    // They asked you: accept, or decline (quietly).
    buttons = icon ? (
      <>
        <button
          type="button"
          onClick={accept}
          disabled={pending}
          aria-label={t('acceptFor', { name: ariaLabel ?? '' })}
          title={t('accept')}
          className={`${round} border-accent/40 bg-accent/10 text-accent hover:bg-accent/20`}
        >
          <Check size={16} aria-hidden />
        </button>
        <button
          type="button"
          onClick={withdraw}
          disabled={pending}
          aria-label={t('declineFor', { name: ariaLabel ?? '' })}
          title={t('decline')}
          className={`${round} border-line bg-canvas text-muted hover:border-ink/60 hover:text-ink`}
        >
          <X size={16} aria-hidden />
        </button>
      </>
    ) : (
      <>
        <button type="button" onClick={accept} disabled={pending} className={marked}>
          <Check size={14} aria-hidden /> {t('accept')}
        </button>
        <button type="button" onClick={withdraw} disabled={pending} className={quiet}>
          {t('decline')}
        </button>
      </>
    );
  } else if (state === 'friends') {
    buttons = icon ? (
      <span className={`${round} border-accent/40 bg-accent/10 text-accent`} title={t('isFriend')}>
        <Check size={16} aria-hidden />
        <span className="sr-only">{t('isFriend')}</span>
      </span>
    ) : (
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        title={t('removeTitle')}
        className={marked}
      >
        <Check size={14} aria-hidden /> {t('remove')}
      </button>
    );
  } else if (state === 'sent') {
    buttons = icon ? (
      <button
        type="button"
        onClick={withdraw}
        disabled={pending}
        aria-label={t('cancelRequest')}
        title={t('cancelRequest')}
        className={`${round} border-accent/40 bg-accent/10 text-accent`}
      >
        <Clock size={16} aria-hidden />
      </button>
    ) : (
      <button
        type="button"
        onClick={withdraw}
        disabled={pending}
        title={t('cancelRequest')}
        className={marked}
      >
        <Clock size={14} aria-hidden /> {t('requestSent')}
      </button>
    );
  } else {
    buttons = icon ? (
      <button
        type="button"
        onClick={send}
        disabled={pending}
        aria-label={ariaLabel ?? t('add')}
        title={t('addTitle')}
        className={`${round} border-line bg-canvas text-muted hover:border-ink/60 hover:text-ink`}
      >
        <UserPlus size={16} aria-hidden />
      </button>
    ) : (
      <button
        type="button"
        onClick={send}
        disabled={pending}
        aria-label={ariaLabel}
        title={t('addTitle')}
        className={quiet}
      >
        <UserPlus size={14} aria-hidden /> {t('add')}
      </button>
    );
  }

  return (
    <span className={`relative inline-flex ${icon ? 'gap-1.5' : 'flex-wrap gap-2'}`}>
      {buttons}
      {error && (
        <span
          role="alert"
          className={`text-xs text-red-500 ${icon ? 'absolute right-0 top-full mt-1 whitespace-nowrap' : 'basis-full'}`}
        >
          {error}
        </span>
      )}
    </span>
  );
}
