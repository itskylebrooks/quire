import { describe, expect, it } from 'vitest';

import { BLOCK_ITEMS, rankBlockItems } from '@features/editor/slash-items';

describe('rankBlockItems', () => {
  it('returns every block in default order without usage', () => {
    expect(rankBlockItems('')).toEqual(BLOCK_ITEMS);
  });

  it('puts the three most-used blocks first', () => {
    const ids = rankBlockItems('', { divider: 5, image: 9, quote: 1, code: 2 }).map((i) => i.id);
    expect(ids.slice(0, 3)).toEqual(['image', 'divider', 'code']);
    expect(ids).toHaveLength(BLOCK_ITEMS.length);
  });

  it('filters by title and keywords, prefix matches first', () => {
    expect(rankBlockItems('list').map((i) => i.id)).toEqual(['bulletList', 'orderedList']);
    expect(rankBlockItems('hr').map((i) => i.id)).toEqual(['divider']);
    expect(rankBlockItems('выноска').map((i) => i.id)).toEqual(['callout']);
  });

  it('returns nothing for unknown queries', () => {
    expect(rankBlockItems('zzz')).toEqual([]);
  });
});
