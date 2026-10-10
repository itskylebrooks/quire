import { readFileSync } from 'node:fs';

import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { parseCsv, readExport } from '@features/import/exports';
import {
  extractMediumArticle,
  extractTeletypeArticle,
  htmlToNodes,
  substackNodes,
} from '@features/import/html';
import { sniffImage } from '@features/import/image-type';
import { classifyImportUrl, isImportImageHost } from '@features/import/sources';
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

describe('Substack and Medium exports', () => {
  const fixture = (name: string) =>
    readFileSync(new URL(`./fixtures/import/${name}`, import.meta.url), 'utf8');
  const zip = (files: Record<string, string>) =>
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([path, text]) => [path, new TextEncoder().encode(text)]),
      ),
    );

  it('reads a Substack export: titles from posts.csv, drafts, and posts without text left out', () => {
    const csv = [
      'post_id,post_date,is_published,email_sent_at,inbox_sent_at,type,audience,title,subtitle,podcast_url',
      '101.first-post,2023-04-12T14:03:22.123Z,true,,,newsletter,everyone,"First post, with a comma",,',
      '102.a-draft,,false,,,newsletter,everyone,"A ""quoted"" draft",,',
      '104.newer,2024-01-02T09:00:00.000Z,true,,,newsletter,only_paid,Newer,,',
      '103.a-thread,2023-05-01T00:00:00.000Z,true,,,thread,everyone,A thread,,',
    ].join('\r\n');
    const read = readExport(
      'substack',
      zip({
        'export/posts.csv': csv,
        'export/posts/101.first-post.html': '<p>One</p>',
        'export/posts/102.a-draft.html': '<p>Two</p>',
        'export/posts/104.newer.html': '<p>Three</p>',
      }),
    );
    expect(read?.posts).toEqual([
      expect.objectContaining({ key: 'substack:104.newer', title: 'Newer', draft: false }),
      expect.objectContaining({
        key: 'substack:101.first-post',
        title: 'First post, with a comma',
        date: '2023-04-12T14:03:22.123Z',
      }),
      expect.objectContaining({
        key: 'substack:102.a-draft',
        title: 'A "quoted" draft',
        draft: true,
        date: null,
      }),
    ]);
    expect(read?.html.get('substack:101.first-post')).toBe('<p>One</p>');
  });

  it('reads a Medium export: posts and drafts, not replies', () => {
    const reply = fixture('medium-post.html').replace(
      'https://medium.com/@mira/walking-the-old-walls-0123abcd4567',
      'https://medium.com/@mira/89abcdef0123',
    );
    const draft = fixture('medium-post.html')
      .replace(/<time[^>]*>[^<]*<\/time>/, '')
      .replace(/<a href="[^"]+" class="p-canonical">[^<]*<\/a>/, '');
    const read = readExport(
      'medium',
      zip({
        'posts/2021-05-03_Walking-the-old-walls-0123abcd4567.html': fixture('medium-post.html'),
        'posts/2021-06-01_89abcdef0123.html': reply,
        'posts/draft_Unfinished-456789abcdef.html': draft,
        'profile/profile.html': '<p>Not a post</p>',
      }),
    );
    expect(read?.posts).toEqual([
      {
        key: 'https://medium.com/@mira/walking-the-old-walls-0123abcd4567',
        title: 'Walking the old walls & gates',
        date: '2021-05-03T08:00:00.000Z',
        draft: false,
        file: 'posts/2021-05-03_Walking-the-old-walls-0123abcd4567.html',
      },
      expect.objectContaining({
        key: 'medium:draft_Unfinished-456789abcdef.html',
        draft: true,
        date: null,
      }),
    ]);
  });

  it('says so when the file is something else', () => {
    expect(readExport('substack', new TextEncoder().encode('not a zip'))).toBeNull();
    expect(readExport('medium', zip({ 'notes.txt': 'hi' }))).toBeNull();
    expect(readExport('substack', zip({ 'posts/1.html': '<p>no list</p>' }))).toBeNull();
  });

  it('parses quoted CSV fields across lines', () => {
    expect(parseCsv('a,b\n"one\ntwo","say ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['one\ntwo', 'say "hi"'],
    ]);
  });

  it('turns a Medium post into Quire blocks without the repeated title or section furniture', () => {
    const article = extractMediumArticle(fixture('medium-post.html'))!;
    expect(article.title).toBe('Walking the old walls & gates');
    const { doc, images } = sourceToDoc(article.nodes, {
      base: 'https://medium.com/',
      headings: { h3: 2, h4: 3 },
    });
    expect(doc.content!.map((block) => [block.type, block.attrs?.level])).toEqual([
      ['paragraph', undefined],
      ['heading', 2],
      ['heading', 3],
      ['image', undefined],
      ['horizontalRule', undefined],
      ['paragraph', undefined],
    ]);
    expect(doc.content![3].attrs).toMatchObject({ title: 'The gate at dawn' });
    expect(images).toEqual(['https://cdn-images-1.medium.com/max/800/1*abc.png']);
  });

  it('turns a Substack post into Quire blocks without subscribe buttons', () => {
    const { doc, images } = sourceToDoc(substackNodes(fixture('substack-post.html')), {
      base: 'https://substack.com/',
      headings: { h1: 2, h2: 2, h3: 3 },
    });
    expect(doc.content!.map((block) => block.type)).toEqual([
      'paragraph',
      'image',
      'heading',
      'paragraph',
    ]);
    expect(doc.content![1].attrs).toMatchObject({ alt: 'An old map', title: 'The map from 1820' });
    expect(JSON.stringify(doc)).not.toMatch(/Subscribe/);
    expect(images).toEqual(['https://substackcdn.com/image/fetch/w_1456/map.jpeg']);
  });

  it('copies images only from the services’ own hosts', () => {
    expect(isImportImageHost('substackcdn.com')).toBe(true);
    expect(isImportImageHost('substack-post-media.s3.amazonaws.com')).toBe(true);
    expect(isImportImageHost('cdn-images-1.medium.com')).toBe(true);
    expect(isImportImageHost('miro.medium.com')).toBe(true);
    expect(isImportImageHost('evil.s3.amazonaws.com')).toBe(false);
    expect(isImportImageHost('medium.com.evil.example')).toBe(false);
  });
});
