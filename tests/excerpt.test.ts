import { describe, expect, it } from 'vitest';

import { buildExcerpt } from '@features/posts/excerpt';

const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('buildExcerpt', () => {
  it('joins text from the first blocks and skips non-text blocks', () => {
    const doc = {
      type: 'doc',
      content: [para('First.'), { type: 'horizontalRule' }, para('Second.')],
    };
    expect(buildExcerpt(doc)).toBe('First. Second.');
  });

  it('separates list items and leaves out headings', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Heading' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [para('One.')] },
            { type: 'listItem', content: [para('Two.')] },
          ],
        },
      ],
    };
    expect(buildExcerpt(doc)).toBe('One. Two.');
  });

  it('cuts long text at a word boundary with an ellipsis', () => {
    const doc = { type: 'doc', content: [para('one two three four five six seven')] };
    expect(buildExcerpt(doc, 16)).toBe('one two three…');
  });

  it('does not double punctuation before the ellipsis', () => {
    const doc = {
      type: 'doc',
      content: [para('Street names changed twice. Then the river moved too.')],
    };
    expect(buildExcerpt(doc, 32)).toBe('Street names changed twice…');
  });

  it('handles empty documents', () => {
    expect(buildExcerpt({ type: 'doc', content: [] })).toBe('');
  });
});
