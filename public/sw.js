/* Quire's service worker: shows push notifications, and a friendly page when offline.
   Pages always come from the network; nothing else is cached. */

const CACHE = 'quire-offline-v1';
const OFFLINE_URL = '/offline';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      // A page request goes out the moment it's made, alongside waking this worker, not after.
      // iOS stops the worker whenever Quire leaves the screen, so without this every return to
      // the installed app waited for it to start before the page was even asked for.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    (async () => {
      try {
        // The request the browser already started (navigationPreload above), else one now.
        return (await event.preloadResponse) || (await fetch(event.request));
      } catch {
        return (await caches.match(OFFLINE_URL)) || Response.error();
      }
    })(),
  );
});

/** Only ever open pages on this site, whatever a message says. */
function sameSitePath(url) {
  try {
    const target = new URL(url, self.location.origin);
    if (target.origin !== self.location.origin) return '/notifications';
    return target.pathname + target.search + target.hash;
  } catch {
    return '/notifications';
  }
}

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  const text = (value, fallback) =>
    typeof value === 'string' && value ? value.slice(0, 300) : fallback;
  event.waitUntil(
    self.registration.showNotification(text(message.title, 'Quire'), {
      body: text(message.body, ''),
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: text(message.tag, undefined),
      data: { url: sameSitePath(message.url) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(
    sameSitePath(event.notification.data && event.notification.data.url),
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          await client.focus();
          if ('navigate' in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
