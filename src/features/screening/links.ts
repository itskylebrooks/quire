import type { JSONContent } from '@tiptap/core';

import { segmentComment } from '@features/comments/comment-text';

/** The most links one post, comment or profile has checked; spam that needs more is held anyway. */
export const MAX_LINKS = 30;

/**
 * Link shorteners: they hide where a link goes, so Web Risk and the blocklist can't see it. Only
 * new accounts are held for them (see rules.ts); people share these all the time.
 */
export const SHORTENERS = [
  'bit.ly',
  'bitly.com',
  'buff.ly',
  'cutt.ly',
  'goo.gl',
  'is.gd',
  'lnkd.in',
  'ow.ly',
  'rb.gy',
  'rebrand.ly',
  's.id',
  'shorturl.at',
  't.co',
  't.ly',
  'tiny.cc',
  'tinyurl.com',
  'v.gd',
] as const;

/** An address as checked: absolute, http(s), at most 2,048 characters. Null for anything else. */
export function checkableLink(href: string): string | null {
  const raw = href.trim();
  const absolute = raw.startsWith('//') ? `https:${raw}` : raw;
  if (!/^https?:\/\//i.test(absolute) || absolute.length > 2048) return null;
  try {
    const url = new URL(absolute);
    return url.hostname ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The site a link goes to: its host, lowercased, without "www." or a trailing dot. */
export function siteOf(link: string): string | null {
  try {
    const host = new URL(link).hostname.toLowerCase().replace(/\.$/, '');
    return host.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/** Whether a site is `domain` or one of its subdomains (shop.example.com is under example.com). */
export function isUnder(site: string, domain: string): boolean {
  return site === domain || site.endsWith(`.${domain}`);
}

const unique = (links: Iterable<string>) => [...new Set(links)].slice(0, MAX_LINKS);

/** The web links in a post's text and photo descriptions (link marks; embeds are allow-listed). */
export function postLinks(content: JSONContent | null | undefined): string[] {
  const found: string[] = [];
  const walk = (node: JSONContent) => {
    for (const mark of node.marks ?? []) {
      if (mark.type !== 'link') continue;
      const link = checkableLink(String(mark.attrs?.href ?? ''));
      if (link) found.push(link);
    }
    for (const child of node.content ?? []) walk(child);
  };
  if (content) walk(content);
  return unique(found);
}

/** The links in a comment, as the comment shows them. */
export function commentLinks(body: string): string[] {
  return unique(
    segmentComment(body, {}).flatMap((segment) => {
      const link = segment.type === 'link' ? checkableLink(segment.href) : null;
      return link ? [link] : [];
    }),
  );
}

/** A profile's links (each already a full http(s) address). */
export function profileLinks(links: readonly string[]): string[] {
  return unique(
    links.flatMap((link) => {
      const normal = checkableLink(link);
      return normal ? [normal] : [];
    }),
  );
}
