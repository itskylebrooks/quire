import type { MetadataRoute } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';

/** Makes Quire installable (home screen, dock, app list). */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [t, locale] = await Promise.all([getTranslations('Shell'), getLocale()]);
  return {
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
}
