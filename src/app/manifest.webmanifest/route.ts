import type { MetadataRoute } from 'next';
import { NextResponse } from 'next/server';
import { getLocale, getTranslations } from 'next-intl/server';

/**
 * Makes Quire installable (home screen, dock, app list). A route of its own rather than Next's
 * manifest file so it can say how long to keep it: the browser asks for the manifest on every
 * page change (the link to it is in the head, which changes with the page), and served with
 * max-age=0, as Next's own was, that was a request to the server each time. Vercel kept that
 * header whatever next.config.mjs said; a response sets its own.
 */
export async function GET() {
  const [t, locale] = await Promise.all([getTranslations('Shell'), getLocale()]);
  const manifest: MetadataRoute.Manifest = {
    id: '/',
    name: 'Quire',
    short_name: 'Quire',
    description: t('tagline'),
    lang: locale,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#fbf9f5',
    theme_color: '#fbf9f5',
    categories: ['social', 'news', 'books'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: t('newPost'), url: '/write' },
      { name: t('notifications'), url: '/notifications' },
    ],
  };
  return NextResponse.json(manifest, {
    headers: {
      'content-type': 'application/manifest+json',
      // A day: its words follow the interface language, which can change in Settings.
      'cache-control': 'public, max-age=86400',
    },
  });
}
