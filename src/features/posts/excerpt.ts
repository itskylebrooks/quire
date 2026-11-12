import type { JSONContent } from '@tiptap/core';

// Headings are left out: an excerpt reads better as running text.
const TEXT_BLOCKS = new Set(['paragraph', 'blockquote', 'bulletList', 'orderedList', 'callout']);

/** Each line with its spaces collapsed, empty lines dropped. */
const tidy = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/**
 * Plain text of a document's first text blocks, cut at a line or word boundary. Line breaks
 * stay, as in a post's full text (plainText): a newline for a line break, a blank line between
 * blocks, so a poem still reads as one where an excerpt is shown whole (emails). Places that
 * need one line (meta descriptions, RSS) use `excerptLine`.
 */
export function buildExcerpt(doc: JSONContent, maxLength = 200): string {
  const parts: string[] = [];

  const visit = (node: JSONContent): string => {
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'hardBreak') return '\n';
    // Children of containers (lists, quotes, callouts) are separate blocks: one per line.
    const separator = node.type === 'paragraph' || node.type === 'heading' ? '' : '\n';
    return (node.content ?? []).map(visit).join(separator);
  };

  for (const block of doc.content ?? []) {
    if (!block.type || !TEXT_BLOCKS.has(block.type)) continue;
    const text = tidy(visit(block));
    if (text) parts.push(text);
    if (parts.join('\n\n').length >= maxLength) break;
  }

  const full = parts.join('\n\n');
  if (full.length <= maxLength) return full;
  const cut = full.slice(0, maxLength);
  // A whole last line reads better than half of one (a poem's), if it doesn't cost too much.
  const lastBreak = cut.lastIndexOf('\n');
  const lastSpace = Math.max(cut.lastIndexOf(' '), lastBreak);
  const at = lastBreak > maxLength * 0.6 ? lastBreak : lastSpace > maxLength * 0.6 ? lastSpace : -1;
  const trimmed = at >= 0 ? cut.slice(0, at) : cut;
  // Drop trailing punctuation so the ellipsis never doubles up ("twice.…").
  return `${trimmed.replace(/[\s.,;:!?…—–-]+$/u, '')}…`;
}

/** An excerpt on one line, for places that can't show line breaks. */
export const excerptLine = (excerpt: string) => excerpt.replace(/\s+/g, ' ').trim();
