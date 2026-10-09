import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

import { ANCHORED_BLOCKS, isAnchor, newAnchor } from '@features/posts/anchors';

/**
 * Stable anchors on top-level blocks ("copy link to this block"). New and split blocks get a
 * fresh one as you edit; opening a post changes nothing, so a live post is never marked as
 * edited just by being opened. Publishing fills any that are still missing.
 */
export const BlockAnchors = Extension.create({
  name: 'blockAnchors',

  addGlobalAttributes() {
    return [
      {
        types: ANCHORED_BLOCKS,
        attributes: {
          anchor: {
            default: null,
            keepOnSplit: false,
            parseHTML: (element) => element.getAttribute('data-anchor'),
            renderHTML: (attributes) =>
              attributes.anchor ? { 'data-anchor': attributes.anchor as string } : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('blockAnchors'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const taken = new Set<string>();
          const tr = state.tr;
          state.doc.forEach((node, offset) => {
            if (!ANCHORED_BLOCKS.includes(node.type.name)) return;
            const current = node.attrs.anchor as unknown;
            if (isAnchor(current) && !taken.has(current)) {
              taken.add(current);
              return;
            }
            const anchor = newAnchor(taken);
            taken.add(anchor);
            tr.setNodeMarkup(offset, undefined, { ...node.attrs, anchor });
          });
          return tr.docChanged ? tr.setMeta('addToHistory', false) : null;
        },
      }),
    ];
  },
});
