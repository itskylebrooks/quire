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
