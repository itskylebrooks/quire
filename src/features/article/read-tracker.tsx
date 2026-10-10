'use client';

import { useEffect, useRef } from 'react';

import { recordRead } from '@features/article/actions';

/**
 * Counts a read: the reader reached the end of the post (this sits right after it) after staying
 * about half the time it takes to read, at least a few seconds and at most a minute and a half.
 * A view only means the page opened; a read means someone got through it, so it weighs more in
 * Trending and Topics. Private, like views: once per reader per post per day, the author's own
 * visits left out.
 */
export function ReadTracker({ postId, words }: { postId: string; words: number }) {
  const sent = useRef(false);
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = mark.current;
    if (!element || sent.current) return;
    const opened = Date.now();
    // Half the reading time at 220 words a minute, between 4 and 90 seconds.
    const needed = Math.min(90_000, Math.max(4_000, (words / 220) * 60_000 * 0.5));
    let reached = false;
    let timer: number | undefined;
    const done = () => {
      if (sent.current) return;
      sent.current = true;
      void recordRead(postId);
    };
    const check = () => {
      if (!reached) return;
      const left = needed - (Date.now() - opened);
      if (left <= 0) done();
      else timer = window.setTimeout(done, left);
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        reached = true;
        observer.disconnect();
        check();
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [postId, words]);
  return <span ref={mark} aria-hidden className="block h-px" />;
}
