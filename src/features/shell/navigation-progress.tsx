'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** How long a page change may take before the line shows: one the browser kept lands within it. */
const SHOW_AFTER_MS = 150;
/** A change that never lands (a tap that led nowhere, say): the line goes rather than creeps on. */
const GIVE_UP_MS = 15_000;

/**
 * A thin line along the top while a page is on its way from the server. Between a tap and the
 * new page nothing on the screen changes, and when the page isn't one the browser kept (a first
 * visit, or one visited a while ago; next.config.mjs, staleTimes) that is half a second to a
 * second on a phone, which read as the app not responding. The line shows once the wait is felt
 * (150ms), creeps toward the end while it lasts, and runs out the moment the address changes
 * (its path or its query: Home's tabs differ only in `?tab=`). A
 * tap on a link and the back gesture start it; nothing else does, so a page that changes by
 * itself (a refresh after saving, say) shows no line.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  // The query too: a change of tab (Home's, Explore's, moderation's) keeps the path, and the line
  // waiting on the path alone crept on for its whole 15 seconds after the tab had come.
  const search = useSearchParams().toString();
  const [state, setState] = useState<'idle' | 'waiting' | 'done'>('idle');
  const timer = useRef(0);

  useEffect(() => {
    const begin = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState('waiting'), SHOW_AFTER_MS);
    };
    // Seen before Next's own handler (capture), which claims the click. Only a plain tap on a
    // link to another page of this site: a new tab, a download or a hash on this page start
    // nothing.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target === '_blank' || link.hasAttribute('download')) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      begin();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', begin);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', begin);
    };
  }, []);

  // The address changed: the page is here. (Nothing to finish when it came before the line.)
  useEffect(() => {
    window.clearTimeout(timer.current);
    setState((current) => (current === 'waiting' ? 'done' : 'idle'));
  }, [pathname, search]);

  useEffect(() => {
    if (state === 'idle') return;
    const wait = window.setTimeout(() => setState('idle'), state === 'done' ? 300 : GIVE_UP_MS);
    return () => window.clearTimeout(wait);
  }, [state]);

  if (state === 'idle') return null;
  return (
    <div
      aria-hidden
      className={`nav-progress pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 origin-left bg-accent-fill ${
        state === 'done' ? 'nav-progress-done' : 'nav-progress-waiting'
      }`}
    />
  );
}
