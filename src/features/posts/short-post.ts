import type { JSONContent } from '@tiptap/core';

import { plainText } from '@features/editor/photo-doc';

/**
 * The most words a post can have and still be shown whole in feeds. The database decides the
 * same way for cards (post_media): word_count up to this, and no long-form blocks.
 */
export const SHORT_POST_WORDS = 150;
const LONG_FORM_BLOCKS = new Set(['heading', 'image', 'embed', 'tableOfContents']);

/** Whether a text post is short: read whole in feeds, so it needs no card or link preview. */
export function isShortPost(doc: JSONContent): boolean {
  if ((doc.content ?? []).some((block) => LONG_FORM_BLOCKS.has(block.type ?? ''))) return false;
  return plainText(doc).split(/\s+/).filter(Boolean).length <= SHORT_POST_WORDS;
}
