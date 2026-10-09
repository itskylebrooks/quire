import type { Editor, Range } from '@tiptap/core';

import type { BlockId } from './slash-items';

/** What an uploaded image node stores: its address, size and smaller copies. */
export type ImageAttrs = {
  src: string;
  width: number | null;
  height: number | null;
  variants: number[];
};

export const imageAttrs = (upload: ImageAttrs): ImageAttrs => ({
  src: upload.src,
  width: upload.width,
  height: upload.height,
  variants: upload.variants,
});

export type BlockOptions = {
  /** Lets the user choose an image; resolves with its node attributes, or null when canceled. */
  pickImage: () => Promise<ImageAttrs | null>;
};

/** Replace the typed "/query" with the chosen block. */
export function insertBlock(
  editor: Editor,
  range: Range,
  id: BlockId,
  options: BlockOptions,
): void {
  const chain = editor.chain().focus().deleteRange(range);

  switch (id) {
    case 'heading2':
      chain.setNode('heading', { level: 2 }).run();
      break;
    case 'heading3':
      chain.setNode('heading', { level: 3 }).run();
      break;
    case 'bulletList':
      chain.toggleBulletList().run();
      break;
    case 'orderedList':
      chain.toggleOrderedList().run();
      break;
    case 'quote':
      chain.setBlockquote().run();
      break;
    case 'callout':
      chain.setCallout().run();
      break;
    case 'divider':
      chain.setHorizontalRule().run();
      break;
    case 'code':
      chain.setCodeBlock().run();
      break;
    case 'embed':
      chain.insertEmbed().run();
      break;
    case 'toc':
      // Follow atom blocks with a paragraph so typing continues below instead of replacing them.
      chain.insertContent([{ type: 'tableOfContents' }, { type: 'paragraph' }]).run();
      break;
    case 'image': {
      chain.run();
      // Remember where the menu was used; the upload can take a while.
      const at = editor.state.selection.from;
      void options.pickImage().then((attrs) => {
        if (!attrs || editor.isDestroyed) return;
        const pos = Math.min(at, editor.state.doc.content.size);
        editor
          .chain()
          .focus()
          .insertContentAt(pos, [{ type: 'image', attrs }, { type: 'paragraph' }])
          .run();
      });
      break;
    }
  }
}
