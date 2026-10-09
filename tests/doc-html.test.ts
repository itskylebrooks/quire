import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';

import { renderDocHtml } from '@features/posts/doc-html';

const text = (value: string, marks?: JSONContent['marks']): JSONContent => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

describe('renderDocHtml', () => {
  it('renders blocks and escapes text', () => {
    const html = renderDocHtml({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text('Intro <now>')] },
        {
          type: 'paragraph',
          content: [
            text('a & b'),
            text(' link', [{ type: 'link', attrs: { href: 'https://example.com/?x="1"' } }]),
          ],
        },
        { type: 'embed', attrs: { provider: 'youtube', id: 'dQw4w9WgXcQ' } },
      ],
    });
    expect(html).toContain('<h2 id="intro-now">Intro &lt;now&gt;</h2>');
    expect(html).toContain('a &amp; b<a href="https://example.com/?x=&quot;1&quot;"> link</a>');
    expect(html).toContain(
      '<a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">View on YouTube</a>',
    );
  });

  it('drops unsafe links, images and embeds', () => {
    const html = renderDocHtml({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [text('x', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])],
        },
        { type: 'image', attrs: { src: 'javascript:alert(1)' } },
        { type: 'embed', attrs: { provider: 'youtube', id: '"><script>' } },
        { type: 'script', content: [text('alert(1)')] },
      ],
    });
    expect(html).toBe('<p>x</p>');
  });
});
