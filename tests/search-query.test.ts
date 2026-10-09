import { describe, expect, it } from 'vitest';

import { likePattern, searchTerms, toPrefixTsQuery } from '@features/search/query';

describe('toPrefixTsQuery', () => {
  it('matches every word, the last as a prefix', () => {
    expect(toPrefixTsQuery('River stai')).toBe('river & stai:*');
    expect(toPrefixTsQuery('Лестница реки')).toBe('лестница & реки:*');
  });

  it('strips tsquery syntax and junk', () => {
    expect(toPrefixTsQuery("a & b | !c:* (d) 'e'")).toBe('a & b & c & d & e:*');
    expect(toPrefixTsQuery('   ')).toBeNull();
    expect(toPrefixTsQuery('!!! ***')).toBeNull();
  });

  it('caps the number and length of words', () => {
    expect(searchTerms('one two three four five six seven eight nine ten')).toHaveLength(8);
    expect(searchTerms('x'.repeat(100))[0]).toHaveLength(40);
  });
});

describe('likePattern', () => {
  it('escapes wildcards', () => {
    expect(likePattern('50%_off\\')).toBe('%50\\%\\_off\\\\%');
  });
});
