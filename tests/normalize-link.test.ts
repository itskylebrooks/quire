import { describe, expect, it } from 'vitest';

import { normalizeLink } from '@features/editor/normalize-link';

describe('normalizeLink', () => {
  it('accepts web links, site paths, anchors and mail', () => {
    expect(normalizeLink('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(normalizeLink('example.com/page')).toBe('https://example.com/page');
    expect(normalizeLink('/@mira/river-stairs')).toBe('/@mira/river-stairs');
    expect(normalizeLink('#the-entrance')).toBe('#the-entrance');
    expect(normalizeLink('mailto:me@example.com')).toBe('mailto:me@example.com');
  });

  it('rejects unsafe or broken links', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,x',
      '//evil.example',
      'not a link',
      'vbscript:x',
      'https://',
      'ftp://example.com',
      '',
    ]) {
      expect(normalizeLink(bad)).toBeNull();
    }
  });
});
