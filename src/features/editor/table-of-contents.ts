import { Node } from '@tiptap/core';

/**
 * Placeholder block replaced by a list of the post's headings when the post is shown.
 * In the editor it renders as a labelled box (see globals.css).
 */
export const TableOfContents = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [{ tag: 'nav[data-toc]' }];
  },

  renderHTML() {
    return ['nav', { 'data-toc': '', class: 'toc-placeholder' }];
  },
});
