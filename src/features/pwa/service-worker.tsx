'use client';

import { useEffect } from 'react';

import { listenForInstall } from './install';

/**
 * Registers the service worker (notifications and the offline page), and starts listening for
 * the browser's offer to install Quire (features/pwa/install.tsx).
 */
export function ServiceWorker() {
  useEffect(() => listenForInstall(), []);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Not fatal: the site works without it, just without notifications.
    });
  }, []);
  return null;
}
