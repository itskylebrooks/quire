import type { JSONContent } from '@tiptap/core';

import { isAnchor } from './anchors';

export type HeadingAnchor = { level: 2 | 3; text: string; id: string };

const plainText = (node: JSONContent): string =>
  node.type === 'text' ? (node.text ?? '') : (node.content ?? []).map(plainText).join('');

/** URL-safe anchor from heading text; keeps non-Latin letters so Cyrillic headings work. */
export function anchorId(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'section'
  );
}

/**
 * Top-level headings in document order with unique ids. The renderer and the table of
 * contents both use this, so links always match.
 */
export function collectHeadings(doc: JSONContent): HeadingAnchor[] {
  const seen = new Map<string, number>();
  const headings: HeadingAnchor[] = [];
  for (const node of doc.content ?? []) {
    if (node.type !== 'heading') continue;
    const text = plainText(node).trim();
    if (!text) continue;
    // A stored anchor is stable across renames; older posts fall back to the text.
    const stored = node.attrs?.anchor;
    if (isAnchor(stored)) {
      headings.push({ level: node.attrs?.level === 3 ? 3 : 2, text, id: stored });
      continue;
    }
    const base = anchorId(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    headings.push({
      level: node.attrs?.level === 3 ? 3 : 2,
      text,
      id: count === 0 ? base : `${base}-${count + 1}`,
    });
  }
  return headings;
}
