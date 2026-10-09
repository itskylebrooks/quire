import { describe, expect, it } from 'vitest';

import { anchorId, collectHeadings } from '@features/posts/headings';

const heading = (level: number, text: string) => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});

describe('collectHeadings', () => {
  it('lists top-level headings with unique ids', () => {
    const doc = {
      type: 'doc',
      content: [
        heading(2, 'Why stairs?'),
        { type: 'paragraph' },
        heading(3, 'How to find them'),
        heading(2, 'Why stairs?'),
      ],
    };
    expect(collectHeadings(doc)).toEqual([
      { level: 2, text: 'Why stairs?', id: 'why-stairs' },
      { level: 3, text: 'How to find them', id: 'how-to-find-them' },
      { level: 2, text: 'Why stairs?', id: 'why-stairs-2' },
    ]);
  });

  it('keeps Cyrillic letters in anchors', () => {
    expect(anchorId('Как найти лестницу')).toBe('как-найти-лестницу');
  });

  it('skips empty headings', () => {
    expect(collectHeadings({ type: 'doc', content: [heading(2, '  ')] })).toEqual([]);
  });
});
