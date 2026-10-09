import type { JSONContent } from '@tiptap/core';

/** Top-level blocks that get a stable anchor, so links to them survive edits. */
export const ANCHORED_BLOCKS = [
  'paragraph',
  'heading',
  'blockquote',
  'callout',
  'codeBlock',
  'bulletList',
  'orderedList',
  'image',
  'embed',
  'tableOfContents',
];

export const ANCHOR_PATTERN = /^[A-Za-z0-9]{6,12}$/;

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const isAnchor = (value: unknown): value is string =>
  typeof value === 'string' && ANCHOR_PATTERN.test(value);

/** A short random anchor not yet in `taken`. */
export function newAnchor(taken: ReadonlySet<string>): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const anchor = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
    if (!taken.has(anchor)) return anchor;
  }
}

/**
 * Gives every top-level anchored block a valid, unique anchor, keeping existing ones. Used when
 * publishing, so every published block can be linked to.
 */
export function ensureAnchors(doc: JSONContent): JSONContent {
  const taken = new Set<string>();
  const content = (doc.content ?? []).map((block) => {
    if (!block.type || !ANCHORED_BLOCKS.includes(block.type)) return block;
    const current = block.attrs?.anchor;
    if (isAnchor(current) && !taken.has(current)) {
      taken.add(current);
      return block;
    }
    const anchor = newAnchor(taken);
    taken.add(anchor);
    return { ...block, attrs: { ...block.attrs, anchor } };
  });
  return { ...doc, content };
}
