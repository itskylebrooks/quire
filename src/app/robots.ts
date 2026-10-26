import type { MetadataRoute } from 'next';

import { AI_CRAWLERS } from '@shared/lib/ai-crawlers';
import { absoluteUrl } from '@shared/lib/site-url';

/**
 * AI crawlers stay out entirely (the middleware also refuses them). Search engines keep to
 * public pages; private and duplicate routes stay out of search, and writers who turned search
 * off get `noindex` on their pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: [...AI_CRAWLERS], disallow: '/' },
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/write',
          '/settings',
          '/notifications',
          '/saved',
          '/import',
          '/login',
          '/search',
          '/welcome',
          '/moderation',
          '/invite/',
          '/offline',
          '/api/',
          '/auth/',
          '/u/',
          '/*/my/',
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
