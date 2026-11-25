import { describe, expect, it } from 'vitest';

import {
  MAX_LINKS,
  commentLinks,
  isUnder,
  checkableLink,
  postLinks,
  profileLinks,
  siteOf,
} from '@features/screening/links';
import { NEW_ACCOUNT_MS, findProblems, type Screening } from '@features/screening/rules';

const DAY = 86_400_000;

describe('links', () => {
  it('keeps web links only, made absolute', () => {
    expect(checkableLink('https://Example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(checkableLink('//cdn.example.com/x')).toBe('https://cdn.example.com/x');
    expect(checkableLink('mailto:me@example.com')).toBeNull();
    expect(checkableLink('/@mira/river')).toBeNull();
    expect(checkableLink('#heading')).toBeNull();
    expect(checkableLink('javascript:alert(1)')).toBeNull();
    expect(checkableLink(`https://example.com/${'a'.repeat(2100)}`)).toBeNull();
  });

  it('names the site without www', () => {
    expect(siteOf('https://www.Example.com/x')).toBe('example.com');
    expect(siteOf('https://shop.example.com.')).toBe('shop.example.com');
    expect(siteOf('not a link')).toBeNull();
  });

  it('counts subdomains as under their domain, not lookalikes', () => {
    expect(isUnder('example.com', 'example.com')).toBe(true);
    expect(isUnder('shop.example.com', 'example.com')).toBe(true);
    expect(isUnder('myexample.com', 'example.com')).toBe(false);
  });

  it('finds every link mark in a post, photo descriptions included, once each', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'see',
              marks: [{ type: 'link', attrs: { href: 'https://a.example/' } }],
            },
            { type: 'text', text: 'here', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'inside', marks: [{ type: 'link', attrs: { href: '#part-2' } }] },
          ],
        },
        {
          type: 'gallery',
          content: [
            {
              type: 'photo',
              content: [
                {
                  type: 'text',
                  text: 'again',
                  marks: [{ type: 'link', attrs: { href: 'https://a.example/' } }],
                },
                {
                  type: 'text',
                  text: 'other',
                  marks: [{ type: 'link', attrs: { href: 'https://b.example/x' } }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(postLinks(doc)).toEqual(['https://a.example/', 'https://b.example/x']);
    expect(postLinks(null)).toEqual([]);
  });

  it('reads a comment’s links as the comment shows them', () => {
    expect(commentLinks('Look: https://a.example/x. And http://b.example, ok?')).toEqual([
      'https://a.example/x',
      'http://b.example/',
    ]);
    expect(commentLinks('No links, just @mira.')).toEqual([]);
  });

  it('checks at most a fixed number of links', () => {
    const many = Array.from({ length: MAX_LINKS + 5 }, (_, n) => `https://s${n}.example/`);
    expect(profileLinks(many)).toHaveLength(MAX_LINKS);
  });
});

describe('findProblems', () => {
  const base: Screening = {
    target: 'post',
    links: ['https://good.example/'],
    accountAgeMs: 30 * DAY,
    blockedSites: [],
    unsafe: new Set(),
  };

  it('passes ordinary links from settled accounts', () => {
    expect(findProblems(base)).toEqual([]);
    expect(findProblems({ ...base, target: 'comment' })).toEqual([]);
    expect(findProblems({ ...base, links: ['https://bit.ly/abc'] })).toEqual([]);
  });

  it('holds links on Google’s list or the blocklist, subdomains included', () => {
    expect(
      findProblems({
        ...base,
        links: ['https://phish.example/login'],
        unsafe: new Set(['https://phish.example/login']),
      }),
    ).toEqual([{ check: 'unsafe_site', url: 'https://phish.example/login' }]);
    expect(
      findProblems({
        ...base,
        links: ['https://www.shop.spam.example/deal'],
        blockedSites: ['spam.example'],
      }),
    ).toEqual([{ check: 'blocked_site', url: 'https://www.shop.spam.example/deal' }]);
  });

  it('holds short links and comment links from new accounts', () => {
    const young = { ...base, accountAgeMs: NEW_ACCOUNT_MS - 1 };
    expect(findProblems({ ...young, links: ['https://t.co/xyz'] })).toEqual([
      { check: 'short_link', url: 'https://t.co/xyz' },
    ]);
    expect(findProblems(young)).toEqual([]);
    expect(findProblems({ ...young, target: 'comment' })).toEqual([
      { check: 'new_account_link', url: 'https://good.example/' },
    ]);
    expect(findProblems({ ...young, target: 'profile' })).toEqual([]);
  });

  it('holds a comment linking a site its writer already linked three times today', () => {
    const comment = { ...base, target: 'comment' as const };
    expect(findProblems({ ...comment, earlierToday: new Map([['good.example', 2]]) })).toEqual([]);
    expect(findProblems({ ...comment, earlierToday: new Map([['good.example', 3]]) })).toEqual([
      { check: 'repeated_link', url: 'https://good.example/' },
    ]);
    expect(findProblems({ ...base, earlierToday: new Map([['good.example', 9]]) })).toEqual([]);
  });
});
