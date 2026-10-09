import { describe, expect, it } from 'vitest';

import { viewSource } from '@features/article/view-source';

describe('viewSource', () => {
  it('puts a visit in one of a few buckets', () => {
    expect(viewSource('', null)).toBe('direct');
    expect(viewSource('https://quire.blog/', null)).toBe('quire');
    expect(viewSource('https://www.google.com/search?q=quire', null)).toBe('search');
    expect(viewSource('https://yandex.ru/search/', null)).toBe('search');
    expect(viewSource('https://t.co/abc', null)).toBe('social');
    expect(viewSource('https://news.ycombinator.com/item?id=1', null)).toBe('social');
    expect(viewSource('https://someone.example/links', null)).toBe('link');
    expect(viewSource('https://someone.example/links', 'email')).toBe('email');
    expect(viewSource('not a url', null)).toBe('direct');
  });
});
