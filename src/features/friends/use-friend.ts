'use client';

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
 * Where you stand with someone, and the ways to change it: ask (which also follows them), take
 * the request back or decline one, accept, remove. Each shows at once and settles when the
 * database answers; then what's around it (Follow, the counts, Friends posts) catches up.
 */
export function useFriend(
  profileId: string,
  initial: FriendState,
  onChange?: (state: FriendState) => void,
) {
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
      router.refresh();
    });
  };

  return {
    state,
    error,
    pending,
    send: () =>
      go('sent', async () => {
        const result = await sendFriendRequest(profileId);
        // Asking someone who'd asked you is a yes.
        if (result.ok && result.state === 'friends') {
          setState('friends');
          onChange?.('friends');
        }
        return result;
      }),
    accept: () => go('friends', () => acceptFriendRequest(profileId)),
    /** Take back your request, or decline theirs (quietly: they aren't told). */
    withdraw: () => go('none', () => withdrawFriendRequest(profileId)),
    remove: () => go('none', () => removeFriend(profileId)),
  };
}

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-60';
/** The looks friend buttons share (Quire's own: rounded rectangles, never circles). */
export const friendLooks = {
  quiet: `${base} border-line hover:border-ink/60`,
  marked: `${base} border-accent/40 bg-accent-soft text-accent`,
  primary: `${base} border-accent bg-accent-fill text-on-accent hover:opacity-90`,
};
