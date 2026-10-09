import { Node, mergeAttributes } from '@tiptap/core';

import { type CalloutColor, DEFAULT_CALLOUT_COLOR, isCalloutColor } from './callout-colors';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Wrap the current block in a callout, or recolor the one around it. */
      setCallout: (color?: CalloutColor) => ReturnType;
      /** Turn the surrounding callout back into plain blocks. */
      unsetCallout: () => ReturnType;
    };
  }
}

/** A colored box that can hold any other blocks. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      color: {
        default: DEFAULT_CALLOUT_COLOR,
        parseHTML: (element) => {
          const color = element.getAttribute('data-color');
          return isCalloutColor(color) ? color : DEFAULT_CALLOUT_COLOR;
        },
        renderHTML: (attributes) => ({ 'data-color': attributes.color }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-callout]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'aside',
      mergeAttributes(HTMLAttributes, {
        'data-callout': '',
        class: `callout callout-${node.attrs.color as string}`,
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCallout:
        (color = DEFAULT_CALLOUT_COLOR) =>
        ({ commands, editor }) =>
          editor.isActive(this.name)
            ? commands.updateAttributes(this.name, { color })
            : commands.wrapIn(this.name, { color }),
      unsetCallout:
        () =>
        ({ state, tr, dispatch }) => {
          // Replace the surrounding callout with its blocks (lift would split it instead).
          const { $from } = state.selection;
          for (let depth = $from.depth; depth > 0; depth--) {
            const node = $from.node(depth);
            if (node.type.name !== this.name) continue;
            if (dispatch) tr.replaceWith($from.before(depth), $from.after(depth), node.content);
            return true;
          }
          return false;
        },
    };
  },
});
