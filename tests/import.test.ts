import { describe, expect, it } from 'vitest';

import { extractTeletypeArticle, htmlToNodes } from '@features/import/html';
import { sniffImage } from '@features/import/image-type';
import { classifyImportUrl } from '@features/import/sources';
import { replaceImages, sourceToDoc, type SourceNode } from '@features/import/to-doc';

const TELEGRAPH = { base: 'https://telegra.ph/Page-10-07', headings: { h3: 2, h4: 3 } } as const;
const TELETYPE = {
  base: 'https://teletype.in/@someone/post',
  headings: { h1: 2, h2: 2, h3: 3, h4: 3 },
} as const;

describe('sourceToDoc (Telegraph nodes)', () => {
  const nodes: SourceNode[] = [
    {
      tag: 'p',
      children: [
        'Hello ',
        { tag: 'strong', children: ['bold ', { tag: 'em', children: ['world'] }] },
      ],
    },
    { tag: 'h3', children: ['Big'] },
    { tag: 'h4', children: ['Small'] },
    {
      tag: 'figure',
      children: [
        { tag: 'img', attrs: { src: '/file/abc.jpg' } },
        { tag: 'figcaption', children: ['Cap'] },
      ],
    },
    {
      tag: 'figure',
      children: [
        {
          tag: 'iframe',
          attrs: {
            src: '/embed/youtube?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ',
          },
        },
      ],
    },
    { tag: 'ul', children: [{ tag: 'li', children: ['one'] }] },
    {
      tag: 'p',
      children: [{ tag: 'a', attrs: { href: 'javascript:alert(1)' }, children: ['bad'] }],
    },
    { tag: 'blockquote', children: ['quoted'] },
    { tag: 'pre', children: ['code\n  here'] },
    { tag: 'p', children: ['  '] },
  ];
  const { doc, images } = sourceToDoc(nodes, TELEGRAPH);
  const types = doc.content!.map((block) => block.type);

  it('maps blocks, dropping empty ones', () => {
    expect(types).toEqual([
      'paragraph',
      'heading',
      'heading',
      'image',
      'embed',
      'bulletList',
      'paragraph',
      'blockquote',
      'codeBlock',
    ]);
    expect(doc.content![1]!.attrs!.level).toBe(2);
    expect(doc.content![2]!.attrs!.level).toBe(3);
  });

  it('keeps marks, nested', () => {
    const [, bold, both] = doc.content![0]!.content!;
    expect(bold).toMatchObject({ text: 'bold ', marks: [{ type: 'bold' }] });
    expect(both!.marks!.map((mark) => mark.type)).toEqual(['bold', 'italic']);
  });

  it('resolves images and unwraps Telegraph players', () => {
    expect(doc.content![3]!.attrs).toMatchObject({
      src: 'https://telegra.ph/file/abc.jpg',
      title: 'Cap',
    });
    expect(images).toEqual(['https://telegra.ph/file/abc.jpg']);
    expect(doc.content![4]!.attrs).toMatchObject({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
  });

  it('drops unsafe links but keeps their text', () => {
    expect(doc.content![6]!.content).toEqual([{ type: 'text', text: 'bad' }]);
  });

  it('wraps loose text and keeps code verbatim', () => {
    expect(doc.content![7]!.content![0]!.type).toBe('paragraph');
    expect(doc.content![8]!.content![0]!.text).toBe('code\n  here');
  });
});

describe('Teletype pages', () => {
  const page = `<html><head><meta property="og:title" content="Fallback"></head><body>
    <h1 itemprop="headline">  My   post </h1>
    <article class="article__content text" itemprop="articleBody">
      <figure class="m_column"><a name="x1"></a><div class="wrap"><noscript><img src="https://img2.teletype.in/files/a.png"></noscript>
        <svg><path d="M0"/></svg></div><div class="loader"><div class="preloader">spin</div></div><figcaption>A view</figcaption></figure>
      <h2>Part one</h2>
      <p data-align="center"><a name="Dqf5"></a>Centered <a href="https://t.me/x" target="_blank">link</a></p>
      <section bg="hsl(323, 50%, 95%)"><p>Inside a callout</p></section>
      <p></p>
      <div class="articleCard m_small"><a href="https://teletype.in/@someone/other"><div class="articleCard-header">Someone</div></a></div>
      <script>alert(1)</script>
    </article></body></html>`;

  it('finds the title and body', () => {
    const article = extractTeletypeArticle(page)!;
    expect(article.title).toBe('My post');
    const { doc, images } = sourceToDoc(article.nodes, TELETYPE);
    expect(doc.content!.map((block) => block.type)).toEqual([
      'image',
      'heading',
      'paragraph',
      'callout',
      'paragraph',
    ]);
    expect(doc.content![0]!.attrs).toMatchObject({
      src: 'https://img2.teletype.in/files/a.png',
      title: 'A view',
    });
    expect(images).toEqual(['https://img2.teletype.in/files/a.png']);
    expect(doc.content![2]!.attrs).toEqual({ textAlign: 'center' });
    expect(doc.content![2]!.content).toEqual([
      { type: 'text', text: 'Centered ' },
      { type: 'text', text: 'link', marks: [{ type: 'link', attrs: { href: 'https://t.me/x' } }] },
    ]);
    expect(doc.content![4]!.content![0]!.text).toBe('https://teletype.in/@someone/other');
    expect(JSON.stringify(doc)).not.toContain('alert');
  });

  it('returns null without an article', () => {
    expect(extractTeletypeArticle('<html><body><p>Hi</p></body></html>')).toBeNull();
  });

  it('parses fragments too', () => {
    expect(htmlToNodes('<p>Hi <b>there</b></p>')).toEqual([
      { tag: 'p', attrs: {}, children: ['Hi ', { tag: 'b', attrs: {}, children: ['there'] }] },
    ]);
  });
});

describe('replaceImages', () => {
  it('re-points copied images and drops the rest without breaking structure', () => {
    const { doc } = sourceToDoc(
      [
        { tag: 'img', attrs: { src: 'https://telegra.ph/file/a.jpg' } },
        {
          tag: 'ul',
          children: [
            {
              tag: 'li',
              children: [{ tag: 'img', attrs: { src: 'https://telegra.ph/file/b.jpg' } }],
            },
          ],
        },
      ],
      TELEGRAPH,
    );
    const next = replaceImages(
      doc,
      new Map([['https://telegra.ph/file/a.jpg', 'https://cdn/x.jpg']]),
    );
    expect(next.content![0]!.attrs!.src).toBe('https://cdn/x.jpg');
    expect(next.content![1]!.content![0]!.content![0]!.type).toBe('paragraph');
    expect(JSON.stringify(next)).not.toContain('b.jpg');
  });
});

describe('classifyImportUrl', () => {
  it('accepts Telegraph pages and Teletype articles', () => {
    expect(classifyImportUrl('https://telegra.ph/Sample-Page-12-15')).toEqual({
      kind: 'telegraph',
      path: 'Sample-Page-12-15',
      canonical: 'https://telegra.ph/Sample-Page-12-15',
    });
    expect(classifyImportUrl('graph.org/Sample-Page-12-15?x=1#y')?.canonical).toBe(
      'https://telegra.ph/Sample-Page-12-15',
    );
    expect(classifyImportUrl('https://teletype.in/@mira/river-stairs/')).toMatchObject({
      kind: 'teletype',
      canonical: 'https://teletype.in/@mira/river-stairs',
    });
    expect(classifyImportUrl('https://someone.teletype.in/sample-post?utm_source=x')).toMatchObject(
      {
        kind: 'teletype',
        canonical: 'https://someone.teletype.in/sample-post',
      },
    );
  });

  it('rejects everything else', () => {
    for (const url of [
      'https://evil.example/@a/b',
      'https://teletype.in.evil.example/@a/b',
      'https://evilteletype.in/x',
      'https://teletype.in/@a',
      'https://teletype.in/@a/b/c',
      'https://user:pw@telegra.ph/Page',
      'https://telegra.ph:8443/Page',
      'https://telegra.ph/',
      'javascript:alert(1)',
      'ftp://telegra.ph/Page',
      'https://a.b.teletype.in/x',
    ]) {
      expect(classifyImportUrl(url)).toBeNull();
    }
  });
});

describe('sniffImage', () => {
  it('trusts bytes, not names', () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))?.type).toBe('image/png');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe('jpg');
    expect(
      sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))
        ?.type,
    ).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  });
});
