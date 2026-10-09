'use client';

import { useEffect, useRef } from 'react';

import { recordView } from '@features/article/actions';

/** Counts one view per page load (guarded against the dev-mode double effect). */
export function ViewTracker({ postId }: { postId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    // Where they came from: the previous page, or the `from` our own emails add to links.
    const from = new URLSearchParams(window.location.search).get('from');
    void recordView(postId, document.referrer, from);
  }, [postId]);
  return null;
}
