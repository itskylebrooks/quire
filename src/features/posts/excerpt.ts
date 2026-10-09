import type { JSONContent } from '@tiptap/core';

// Headings are left out: an excerpt reads better as running text.
const TEXT_BLOCKS = new Set(['paragraph', 'blockquote', 'bulletList', 'orderedList', 'callout']);

/** Plain text of a document's first text blocks, cut at a word boundary. */
export function buildExcerpt(doc: JSONContent, maxLength = 200): string {
  const parts: string[] = [];

  const visit = (node: JSONContent): string => {
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'hardBreak') return ' ';
    // Children of containers (lists, quotes, callouts) are separate blocks: keep a space between them.
    const separator = node.type === 'paragraph' || node.type === 'heading' ? '' : ' ';
    return (node.content ?? []).map(visit).join(separator);
  };

  for (const block of doc.content ?? []) {
    if (!block.type || !TEXT_BLOCKS.has(block.type)) continue;
    const text = visit(block).replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
    if (parts.join(' ').length >= maxLength) break;
  }

  const full = parts.join(' ');
  if (full.length <= maxLength) return full;
  const cut = full.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
  // Drop trailing punctuation so the ellipsis never doubles up ("twice.…").
  return `${trimmed.replace(/[\s.,;:!?…—–-]+$/u, '')}…`;
}
