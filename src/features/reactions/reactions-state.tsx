'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, createContext, useContext, useState, useTransition } from 'react';

import type { ReactionSummary } from '@features/posts/types';
import { useLoginHref } from '@shared/lib/use-login-href';

import { toggleReaction } from './actions';
import { DEFAULT_REACTIONS } from './emoji-list';
import { isDefaultReaction } from './summary';

/** What a double tap on a photo sends: a like. A heart means more, so it's chosen, not tapped. */
export const QUICK_REACTION = DEFAULT_REACTIONS[0].emoji;

/** Apply a toggle locally so the bar responds before the server does. */
export function applyToggle(list: ReactionSummary[], emoji: string): ReactionSummary[] {
  const existing = list.find((entry) => entry.emoji === emoji);
  const next = existing
    ? list.map((entry) =>
        entry.emoji === emoji
          ? { ...entry, mine: !entry.mine, count: entry.count + (entry.mine ? -1 : 1) }
          : entry,
      )
    : [...list, { emoji, count: 1, mine: true }];
  return next.filter((entry) => entry.count > 0 || isDefaultReaction(entry.emoji));
}

type ReactionsState = {
  reactions: ReactionSummary[];
  signedIn: boolean;
  error: string | null;
  /** Off to sign in, for a signed-out reader who reaches for a reaction. */
  signIn: () => void;
  /** Add the emoji, or take it back if it's the reader's already. Signed out, leads to sign-in. */
  toggle: (emoji: string) => void;
  /** Add the quick reaction unless it's there already (a double tap never takes it back). */
  quick: () => boolean;
};

const ReactionsContext = createContext<ReactionsState | null>(null);

/**
 * One post's reactions, shared by everything that reacts to it: the bar under it, and its
 * photos, where a double tap sends a like. On a card and on the post page alike.
 */
export function ReactionsProvider({
  postId,
  initial,
  signedIn,
  children,
}: {
  postId: string;
  initial: ReactionSummary[];
  signedIn: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const loginHref = useLoginHref();
  const [reactions, setReactions] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const send = (list: ReactionSummary[], emoji: string) => {
    setError(null);
    setReactions(applyToggle(list, emoji));
    startTransition(async () => {
      const result = await toggleReaction(postId, emoji);
      const expectedAdded = !list.find((entry) => entry.emoji === emoji)?.mine;
      if (!result.ok) {
        setReactions(list);
        setError(result.error);
      } else if (result.added !== expectedAdded) {
        // Another tab changed it first: take the server's state.
        setReactions(list);
        router.refresh();
      }
    });
  };

  const signIn = () => router.push(loginHref);
  const toggle = (emoji: string) => {
    if (!signedIn) {
      signIn();
      return;
    }
    send(reactions, emoji);
  };

  const quick = () => {
    // Signed out, a double tap does nothing: leaving the feed for a stray tap would be worse.
    if (!signedIn) return false;
    if (!reactions.some((entry) => entry.emoji === QUICK_REACTION && entry.mine)) {
      send(reactions, QUICK_REACTION);
    }
    return true;
  };

  return (
    <ReactionsContext.Provider value={{ reactions, signedIn, error, signIn, toggle, quick }}>
      {children}
    </ReactionsContext.Provider>
  );
}

/** The post's reactions, or null where nobody can react (reactions off, or no provider). */
export function useReactions(): ReactionsState | null {
  return useContext(ReactionsContext);
}
