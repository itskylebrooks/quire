import { type DefaultTreeAdapterMap, parse, parseFragment } from 'parse5';

import type { SourceNode } from './to-doc';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

/** Attributes the converter reads; everything else is dropped. */
const KEPT = new Set(['href', 'src', 'alt', 'class', 'style', 'data-align', 'itemprop']);
const DROPPED = new Set(['script', 'style', 'svg', 'template', 'head']);

const isElement = (node: Node): node is Element => 'tagName' in node;

function toSource(node: Node): SourceNode | null {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterMap['textNode']).value;
  if (!isElement(node) || DROPPED.has(node.tagName)) return null;
  const attrs: Record<string, string> = {};
  for (const attr of node.attrs) if (KEPT.has(attr.name)) attrs[attr.name] = attr.value;
  const children = (node.tagName === 'template' ? [] : node.childNodes)
    .map(toSource)
    .filter((child): child is SourceNode => child !== null);
  return { tag: node.tagName, attrs, children };
}

// Parsed as if scripts were off, so <noscript> holds real elements (Teletype puts images there).
const OPTIONS = { scriptingEnabled: false } as const;

export function htmlToNodes(html: string): SourceNode[] {
  return parseFragment(html, OPTIONS)
    .childNodes.map(toSource)
    .filter((node): node is SourceNode => node !== null);
}

function findElement(node: Node, test: (element: Element) => boolean): Element | null {
  if (isElement(node) && test(node)) return node;
  for (const child of 'childNodes' in node ? node.childNodes : []) {
    const found = findElement(child, test);
    if (found) return found;
  }
  return null;
}

const attr = (element: Element, name: string) =>
  element.attrs.find((entry) => entry.name === name)?.value;

function text(node: Node): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterMap['textNode']).value;
  return 'childNodes' in node ? node.childNodes.map(text).join('') : '';
}

/** A Teletype article page: its title and body, or null if the page has no article. */
export function extractTeletypeArticle(
  html: string,
): { title: string; nodes: SourceNode[] } | null {
  const document = parse(html, OPTIONS);
  const body = findElement(document, (element) => attr(element, 'itemprop') === 'articleBody');
  if (!body) return null;
  const headline = findElement(document, (element) => attr(element, 'itemprop') === 'headline');
  const ogTitle = findElement(
    document,
    (element) => element.tagName === 'meta' && attr(element, 'property') === 'og:title',
  );
  const title = (headline ? text(headline) : (ogTitle && attr(ogTitle, 'content')) || '')
    .replace(/\s+/g, ' ')
    .trim();
  const source = toSource(body);
  return { title, nodes: source && typeof source !== 'string' ? (source.children ?? []) : [] };
}

const classes = (node: SourceNode) =>
  typeof node === 'string' ? [] : (node.attrs?.class ?? '').split(/\s+/).filter(Boolean);

/** Rebuild a tree: `visit` returns the node to keep (changed or not), or null to drop it. */
function rewrite(
  nodes: SourceNode[],
  visit: (node: SourceNode) => SourceNode | null,
): SourceNode[] {
  return nodes.flatMap((node) => {
    const kept = visit(node);
    if (kept === null) return [];
    if (typeof kept === 'string' || !kept.children) return [kept];
    return [{ ...kept, children: rewrite(kept.children, visit) }];
  });
}

/** Substack's furniture: subscribe and share buttons, the image zoom icon. */
const SUBSTACK_DROPPED = [
  'subscription-widget-wrap',
  'subscription-widget',
  'subscribe-widget',
  'button-wrapper',
  'captioned-button-wrap',
  'share-dialog',
  'image-link-expand',
  'restack-image',
];

/** A post's body from Substack's export (the file holds the body alone). */
export function substackNodes(html: string): SourceNode[] {
  return rewrite(htmlToNodes(html), (node) =>
    classes(node).some((name) => SUBSTACK_DROPPED.includes(name)) ? null : node,
  );
}

/**
 * A post from Medium's export: its title and body. Medium repeats the title (and subtitle) at
 * the top of the body and splits the body into sections, each opening with a divider; the first
 * divider and the repeated title go, and sections are plain containers (not callouts).
 */
export function extractMediumArticle(html: string): { title: string; nodes: SourceNode[] } | null {
  const document = parse(html, OPTIONS);
  const body = findElement(document, (element) => attr(element, 'data-field') === 'body');
  if (!body) return null;
  const heading = findElement(
    document,
    (element) => element.tagName === 'h1' && (attr(element, 'class') ?? '').includes('p-name'),
  );
  const title = (heading ? text(heading) : '').replace(/\s+/g, ' ').trim();
  const source = toSource(body);
  let first = true;
  const nodes = rewrite(
    source && typeof source !== 'string' ? (source.children ?? []) : [],
    (node) => {
      if (typeof node === 'string') return node;
      if (classes(node).includes('graf--title')) return null;
      if (node.tag === 'hr' && first) {
        first = false;
        return null;
      }
      return node.tag === 'section' ? { ...node, tag: 'div' } : node;
    },
  );
  return { title, nodes };
}
