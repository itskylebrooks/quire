'use client';

import { useTimeZone } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { TIME_ZONE_COOKIE } from '@i18n/time-zone';

/**
 * Tells the server which time zone this browser is in, so dates come out in the reader's own
 * (the first page of a first visit uses the host's guess). When the page was drawn in another
 * zone, it's drawn again once; after that the cookie is right and nothing happens.
 */
export function TimeZoneSync() {
  const shown = useTimeZone();
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here) return;
    const value = encodeURIComponent(here);
    if (!document.cookie.split('; ').includes(`${TIME_ZONE_COOKIE}=${value}`)) {
      document.cookie = `${TIME_ZONE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
    }
    // Only if the cookie took (it may be blocked), or this would draw the page again for nothing.
    if (here !== shown && document.cookie.includes(`${TIME_ZONE_COOKIE}=${value}`)) {
      router.refresh();
    }
  }, [shown, router]);
  return null;
}
