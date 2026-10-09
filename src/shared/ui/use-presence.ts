'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

export type PresenceState = 'open' | 'closed';

/**
 * Keeps an element mounted while it animates out. Render it while `mounted`, with
 * data-state={state}: it mounts as "closed", switches to "open" before the first paint so the
 * enter transition runs, and stays mounted as "closed" for `duration` ms after `open` turns false.
 */
export function usePresence(open: boolean, duration = 200) {
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<PresenceState>('closed');

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    setState('closed');
    const timer = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(timer);
  }, [open, duration]);

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    // Commit the "closed" styles first so switching to "open" transitions instead of jumping.
    void document.body.offsetHeight;
    setState('open');
  }, [mounted, open]);

  return { mounted, state };
}
