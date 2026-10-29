'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Keeps a server-rendered list fresh without live delivery: it is rendered again on opening (the
 * router keeps a page for a while after a visit, and this one changes behind its back: a thread
 * read, a message sent), every so often while the tab is in view, and whenever the tab comes
 * back. (Live delivery is off on purpose: docs/decisions.md.)
 */
export function Refresher({ everyMs = 60_000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    refresh();
    const timer = setInterval(refresh, everyMs);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [router, everyMs]);
  return null;
}
