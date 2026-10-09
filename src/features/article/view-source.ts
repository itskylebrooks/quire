import { SITE_URL } from '@shared/lib/site-url';

const SEARCH_ENGINES =
  /(^|\.)(google|bing|duckduckgo|yandex|baidu|ecosia|qwant|startpage|yahoo)\./i;
const SOCIAL =
  /(^|\.)(x\.com|twitter\.com|t\.co|facebook\.com|instagram\.com|t\.me|telegram\.me|vk\.com|reddit\.com|linkedin\.com|threads\.net|mastodon\.social|bsky\.app|news\.ycombinator\.com)$/i;

/** One of a few buckets for the stats page, never the referring address itself. */
export function viewSource(referrer: string, from: unknown): ViewSource {
  if (from === 'email') return 'email';
  if (!referrer) return 'direct';
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (host === new URL(SITE_URL).hostname || host === 'localhost') return 'quire';
    if (SEARCH_ENGINES.test(host)) return 'search';
    if (SOCIAL.test(host)) return 'social';
    return 'link';
  } catch {
    return 'direct';
  }
}

export type ViewSource = 'direct' | 'quire' | 'search' | 'social' | 'email' | 'link';
