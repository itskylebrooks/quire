'use client';

import { useEffect } from 'react';

import { TIME_ZONE_COOKIE } from '@i18n/time-zone';
import { browserCookieSecure } from '@shared/lib/cookies';

/**
 * Tells the server which time zone this browser is in, so dates come out in the reader's own. It
 * only writes the cookie: the page already open keeps the host's guess (on Vercel, from where the
 * request came from, nearly always the same), and every page after uses the browser's. Redrawing
 * the open page instead was tried, and it could stall what that page was loading (the
 * notifications panel opened from /notifications never loaded).
 */
export function TimeZoneSync() {
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here) return;
    const value = encodeURIComponent(here);
    if (!document.cookie.split('; ').includes(`${TIME_ZONE_COOKIE}=${value}`)) {
      document.cookie = `${TIME_ZONE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax${browserCookieSecure()}`;
    }
  }, []);
  return null;
}
