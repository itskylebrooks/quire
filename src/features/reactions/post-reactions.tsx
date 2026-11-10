'use client';

import type { ReactNode } from 'react';

import type { ReactionSummary } from '@features/posts/types';
import { useShell } from '@features/shell/shell-context';

import { ReactionsProvider } from './reactions-state';

/**
 * A post's reactions, for its bar and its photos (a double tap sends a like), on a card or on the
 * post page. Without them (reactions off, the writer's own lists) what's inside is as it is.
 */
export function PostReactions({
  postId,
  initial,
  children,
}: {
  postId: string;
  initial: ReactionSummary[] | null;
  children: ReactNode;
}) {
  const { signedIn } = useShell();
  if (!initial) return children;
  return (
    <ReactionsProvider postId={postId} initial={initial} signedIn={signedIn}>
      {children}
    </ReactionsProvider>
  );
}
