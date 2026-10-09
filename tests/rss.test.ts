import { describe, expect, it } from 'vitest';

import { buildRss } from '@features/rss/build';

describe('buildRss', () => {
  it('escapes text and keeps HTML inside CDATA', () => {
    const xml = buildRss({
      title: 'Mira & <friends>',
      link: 'https://quire.blog/@mira',
      selfLink: 'https://quire.blog/@mira/rss',
      description: 'Walks "and" maps',
      items: [
        {
          title: 'Tricky ]]> title',
          link: 'https://quire.blog/@mira/a?b=1&c=2',
          pubDate: '2026-10-06T10:00:00Z',
          description: 'x\u0001y',
          html: '<p>Break ]]> out</p>',
        },
      ],
    });
    expect(xml).toContain('<title>Mira &amp; &lt;friends&gt;</title>');
    expect(xml).toContain('<link>https://quire.blog/@mira/a?b=1&amp;c=2</link>');
    expect(xml).toContain('<description>xy</description>');
    expect(xml).toContain('<![CDATA[<p>Break ]]]]><![CDATA[> out</p>]]>');
    expect(xml).toContain('<pubDate>Tue, 06 Oct 2026 10:00:00 GMT</pubDate>');
    expect(xml.match(/]]>/g)?.length).toBe(2);
  });
});
