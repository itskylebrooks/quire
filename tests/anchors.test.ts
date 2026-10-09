import { describe, expect, it } from 'vitest';

import { ensureAnchors, isAnchor } from '@features/posts/anchors';
import { collectHeadings } from '@features/posts/headings';

const p = (anchor?: string) => ({ type: 'paragraph', attrs: anchor ? { anchor } : {} });

describe('ensureAnchors', () => {
  it('fills missing anchors, keeps valid ones and fixes duplicates', () => {
    const doc = ensureAnchors({
      type: 'doc',
      content: [p('keepMe01'), p(), p('keepMe01'), p('bad!'), { type: 'horizontalRule' }],
    });
    const anchors = doc.content!.map((block) => block.attrs?.anchor);
    expect(anchors[0]).toBe('keepMe01');
    expect(anchors.slice(1, 4).every(isAnchor)).toBe(true);
    expect(new Set(anchors.slice(0, 4)).size).toBe(4);
    expect(anchors[4]).toBeUndefined();
  });
});

describe('collectHeadings', () => {
  it('prefers a heading anchor over its text, so renaming keeps links working', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, anchor: 'Hx7k2mQa' },
          content: [{ type: 'text', text: 'Renamed' }],
        },
      ],
    };
    expect(collectHeadings(doc)[0]!.id).toBe('Hx7k2mQa');
  });
});
