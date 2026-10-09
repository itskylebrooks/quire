'use client';

import { useEffect } from 'react';

/** Registers the service worker (notifications and the offline page). */
export function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Not fatal: the site works without it, just without notifications.
    });
  }, []);
  return null;
}
