import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';

import { detectLanguage, typographText } from './typography';

type Replacement = { from: number; to: number; text: string; node: PMNode };

/** Run the typography cleaner over the selected blocks, or the whole post if nothing is selected. */
export function applyTypography(editor: Editor): boolean {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  const [start, end] = empty ? [0, state.doc.content.size] : [from, to];
  const replacements: Replacement[] = [];

  state.doc.nodesBetween(start, end, (block, blockPos) => {
    if (!block.isTextblock) return true;
    if (block.type.spec.code) return false;

    const language = detectLanguage(block.textContent);
    let before = '';
    block.forEach((child, offset) => {
      if (!child.isText || !child.text) {
        before = ' ';
        return;
      }
      const isCode = child.marks.some((mark) => mark.type.spec.code);
      if (!isCode) {
        const text = typographText(child.text, language, before);
        if (text !== child.text) {
          const pos = blockPos + 1 + offset;
          replacements.push({ from: pos, to: pos + child.nodeSize, text, node: child });
        }
      }
      before = child.text.slice(-1);
    });
    return false;
  });

  if (replacements.length === 0) return false;
  const tr = state.tr;
  // Apply from the end so earlier positions stay valid.
  for (const { from, to, text, node } of replacements.reverse()) {
    tr.replaceWith(from, to, state.schema.text(text, node.marks));
  }
  editor.view.dispatch(tr);
  return true;
}
