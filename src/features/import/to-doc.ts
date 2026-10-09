import type { JSONContent } from '@tiptap/core';

import { parseEmbed } from '@features/embeds/providers';

/** Telegraph's content format, which Teletype pages are converted into as well. */
export type SourceNode =
  string | { tag: string; attrs?: Record<string, string>; children?: SourceNode[] };

type Element = Exclude<SourceNode, string>;

export type ConvertOptions = {
  /** Base address for relative links and images. */
  base: string;
  /** Which source headings become Quire's large (2) and small (3) headings. */
  headings: Record<string, 2 | 3>;
};

type Mark = { type: string; attrs?: Record<string, unknown> };

const MARKS: Record<string, Mark> = {
  strong: { type: 'bold' },
  b: { type: 'bold' },
  em: { type: 'italic' },
  i: { type: 'italic' },
  u: { type: 'underline' },
  s: { type: 'strike' },
  del: { type: 'strike' },
  strike: { type: 'strike' },
  code: { type: 'code' },
};

const INLINE = new Set([
  ...Object.keys(MARKS),
  'a',
  'span',
  'br',
  'mark',
  'sub',
  'sup',
  'small',
  'abbr',
  'time',
  'label',
  'cite',
  'q',
  'img',
]);

/** Never content: scripts, icons, controls, loading spinners. */
const SKIP = new Set([
  'script',
  'style',
  'svg',
  'button',
  'form',
  'input',
  'template',
  'video',
  'audio',
]);

const MAX_BLOCKS = 5000;

const isElement = (node: SourceNode): node is Element => typeof node !== 'string';

function absolute(url: string | undefined, base: string): string | null {
  if (!url) return null;
  try {
    const resolved = new URL(url, base);
    return resolved.protocol === 'https:' || resolved.protocol === 'http:' ? resolved.href : null;
  } catch {
    return null;
  }
}

function safeHref(url: string | undefined, base: string): string | null {
  if (url && /^mailto:[^\s]+$/i.test(url)) return url;
  return absolute(url, base);
}

function textOf(node: SourceNode): string {
  if (!isElement(node)) return node;
  if (node.tag === 'br') return '\n';
  return (node.children ?? []).map(textOf).join('');
}

function find(node: SourceNode, tag: string): Element | null {
  if (!isElement(node)) return null;
  if (node.tag === tag) return node;
  for (const child of node.children ?? []) {
    const found = find(child, tag);
    if (found) return found;
  }
  return null;
}

const hasClass = (node: Element, name: string) =>
  (node.attrs?.class ?? '').split(/\s+/).some((value) => value.includes(name));

class Converter {
  readonly images: string[] = [];
  private blocks = 0;

  constructor(private readonly options: ConvertOptions) {}

  blocksOf(nodes: SourceNode[]): JSONContent[] {
    const out: JSONContent[] = [];
    let run: SourceNode[] = [];
    const flush = () => {
      out.push(...this.paragraphs(run));
      run = [];
    };
    for (const node of nodes) {
      if (!isElement(node) || INLINE.has(node.tag)) run.push(node);
      else {
        flush();
        out.push(...this.block(node));
      }
    }
    flush();
    return out;
  }

  private count<T extends JSONContent>(block: T): T[] {
    this.blocks += 1;
    if (this.blocks > MAX_BLOCKS) throw new Error('too-large');
    return [block];
  }

  private block(node: Element): JSONContent[] {
    const children = node.children ?? [];
    if (SKIP.has(node.tag) || hasClass(node, 'loader')) return [];
    switch (node.tag) {
      case 'p':
        return this.paragraphs(children, this.alignment(node));
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const content = this.inline(children, []);
        if (content.length === 0) return [];
        const level = this.options.headings[node.tag] ?? 3;
        return this.count({ type: 'heading', attrs: { level, ...this.alignment(node) }, content });
      }
      case 'blockquote':
      case 'aside': {
        const content = this.blocksOf(children);
        return content.length ? this.count({ type: 'blockquote', content }) : [];
      }
      case 'section': {
        // Teletype's callouts.
        const content = this.blocksOf(children);
        return content.length ? this.count({ type: 'callout', content }) : [];
      }
      case 'ul':
      case 'ol': {
        const items = children.filter(isElement).flatMap((item) => {
          if (item.tag !== 'li') return [];
          const content = this.blocksOf(item.children ?? []);
          if (content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
          return [{ type: 'listItem', content }];
        });
        if (items.length === 0) return [];
        return this.count({
          type: node.tag === 'ol' ? 'orderedList' : 'bulletList',
          content: items,
        });
      }
      case 'pre': {
        const text = textOf(node).replace(/\n$/, '');
        return text.trim()
          ? this.count({ type: 'codeBlock', content: [{ type: 'text', text }] })
          : [];
      }
      case 'hr':
        return this.count({ type: 'horizontalRule' });
      case 'img':
        return this.image(node, '');
      case 'iframe':
        return this.embed(node.attrs?.src);
      case 'figure': {
        const caption = find(node, 'figcaption');
        const img = find(node, 'img');
        if (img) return this.image(img, caption ? textOf(caption).trim() : '');
        const frame = find(node, 'iframe');
        if (frame) return this.embed(frame.attrs?.src);
        const link = find(node, 'a');
        return link ? this.embed(link.attrs?.href) : [];
      }
      case 'br':
        return [];
      default: {
        // A card linking to another article: keep the link, not the card's furniture.
        if (hasClass(node, 'articleCard')) {
          const href = safeHref(find(node, 'a')?.attrs?.href, this.options.base);
          return href
            ? this.count({
                type: 'paragraph',
                content: [{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }],
              })
            : [];
        }
        // Containers (div, noscript, article…) contribute their contents.
        return this.blocksOf(children);
      }
    }
  }

  private alignment(node: Element): { textAlign?: string } {
    const align =
      node.attrs?.['data-align'] ?? /text-align:\s*(\w+)/.exec(node.attrs?.style ?? '')?.[1];
    return align === 'center' || align === 'right' ? { textAlign: align } : {};
  }

  /** Inline content as one paragraph; images inside it follow as their own blocks. */
  private paragraphs(nodes: SourceNode[], attrs: Record<string, unknown> = {}): JSONContent[] {
    const lifted: Element[] = [];
    const content = trim(this.inline(nodes, [], lifted));
    const out: JSONContent[] = content.length
      ? this.count({
          type: 'paragraph',
          ...(Object.keys(attrs).length ? { attrs } : {}),
          content,
        })
      : [];
    for (const img of lifted) out.push(...this.image(img, ''));
    return out;
  }

  private inline(nodes: SourceNode[], marks: Mark[], lifted: Element[] = []): JSONContent[] {
    const out: JSONContent[] = [];
    for (const node of nodes) {
      if (!isElement(node)) {
        const text = node.replace(/\s+/g, ' ');
        if (text) out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
        continue;
      }
      if (SKIP.has(node.tag)) continue;
      if (node.tag === 'br') {
        out.push({ type: 'hardBreak' });
        continue;
      }
      if (node.tag === 'img') {
        lifted.push(node);
        continue;
      }
      let next = marks;
      const mark =
        node.tag === 'a'
          ? (() => {
              const href = safeHref(node.attrs?.href, this.options.base);
              return href ? { type: 'link', attrs: { href } } : null;
            })()
          : MARKS[node.tag];
      if (mark && !marks.some((existing) => existing.type === mark.type)) next = [...marks, mark];
      out.push(...this.inline(node.children ?? [], next, lifted));
    }
    return out;
  }

  private image(node: Element, caption: string): JSONContent[] {
    const src = absolute(node.attrs?.src, this.options.base);
    if (!src) return [];
    this.images.push(src);
    return this.count({
      type: 'image',
      attrs: {
        src,
        alt: (node.attrs?.alt ?? '').slice(0, 500) || null,
        title: caption.slice(0, 500) || null,
      },
    });
  }

  private embed(src: string | undefined): JSONContent[] {
    const url = absolute(src, this.options.base);
    if (!url) return [];
    // Telegraph wraps players as /embed/youtube?url=<original link>.
    const inner = new URL(url).searchParams.get('url');
    const embed = parseEmbed(inner ?? url);
    if (embed) return this.count({ type: 'embed', attrs: { ...embed } });
    const href = inner ? absolute(inner, this.options.base) : url;
    return href
      ? this.count({
          type: 'paragraph',
          content: [{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }],
        })
      : [];
  }
}

/** Drop whitespace at the edges of a paragraph, and edge line breaks. */
function trim(content: JSONContent[]): JSONContent[] {
  const out = [...content];
  while (out[0]?.type === 'hardBreak') out.shift();
  while (out.at(-1)?.type === 'hardBreak') out.pop();
  const first = out[0];
  if (first?.type === 'text') first.text = first.text!.replace(/^\s+/, '');
  const last = out.at(-1);
  if (last?.type === 'text') last.text = last.text!.replace(/\s+$/, '');
  return out.filter((node) => node.type !== 'text' || node.text);
}

/**
 * Convert source content into a Quire document. Returns the images it contains (absolute
 * addresses), so the importer can copy them into Quire's storage. Throws "too-large" for
 * documents beyond a sane size.
 */
export function sourceToDoc(
  nodes: SourceNode[],
  options: ConvertOptions,
): { doc: JSONContent; images: string[] } {
  const converter = new Converter(options);
  const content = converter.blocksOf(nodes);
  return {
    doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] },
    images: [...new Set(converter.images)],
  };
}

/** Point images at their new addresses; images that could not be copied are left out. */
export function replaceImages(doc: JSONContent, copied: Map<string, string>): JSONContent {
  const visit = (node: JSONContent): JSONContent | null => {
    if (node.type === 'image') {
      const src = copied.get(String(node.attrs?.src ?? ''));
      return src ? { ...node, attrs: { ...node.attrs, src } } : null;
    }
    if (!node.content) return node;
    const content = node.content.map(visit).filter((child): child is JSONContent => child !== null);
    // A list item must start with a paragraph; a callout or quote can't be empty.
    if (node.type === 'listItem' && content[0]?.type !== 'paragraph') {
      content.unshift({ type: 'paragraph' });
    }
    if (content.length === 0 && node.type !== 'paragraph' && node.type !== 'heading') {
      return node.type === 'doc' ? { ...node, content: [{ type: 'paragraph' }] } : null;
    }
    return { ...node, content };
  };
  return visit(doc) ?? { type: 'doc', content: [{ type: 'paragraph' }] };
}
