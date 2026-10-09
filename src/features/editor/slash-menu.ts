import { Extension, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';

import { type BlockOptions, insertBlock } from './block-commands';
import {
  type BlockId,
  type BlockItem,
  loadBlockUsage,
  rankBlockItems,
  recordBlockUsage,
} from './slash-items';

export type SlashMenuState = {
  open: boolean;
  items: BlockItem[];
  index: number;
  rect: DOMRect | null;
};

const CLOSED: SlashMenuState = { open: false, items: [], index: 0, rect: null };

/** Tiny external store so a React component can render the menu the plugin drives. */
export function createSlashMenuStore() {
  let state = CLOSED;
  let chooser: ((index: number) => void) | null = null;
  const listeners = new Set<() => void>();
  const set = (next: SlashMenuState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => state,
    set,
    close: () => set(CLOSED),
    /** Insert the item at `index`; wired up by the editor plugin. */
    choose: (index: number) => chooser?.(index),
    setChooser: (fn: (index: number) => void) => {
      chooser = fn;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type SlashMenuStore = ReturnType<typeof createSlashMenuStore>;

export const SlashMenu = Extension.create<
  {
    store: SlashMenuStore | null;
    /** Block names in the writer's language, searched too. */
    titles: Partial<Record<BlockId, string>>;
    /** The blocks on offer right now, or null for all of them. */
    blocks: () => BlockId[] | null;
  } & BlockOptions
>({
  name: 'slashMenu',

  addOptions() {
    return { store: null, titles: {}, blocks: () => null, pickImage: async () => null };
  },

  addProseMirrorPlugins() {
    const store = this.options.store;
    if (!store) return [];
    let range: Range | null = null;

    const choose = (item: BlockItem | undefined) => {
      if (!item || !range) return;
      recordBlockUsage(item.id);
      insertBlock(this.editor, range, item.id, { pickImage: this.options.pickImage });
      store.close();
    };
    store.setChooser((index) => choose(store.get().items[index]));

    return [
      Suggestion<BlockItem>({
        editor: this.editor,
        pluginKey: new PluginKey('slashMenu'),
        char: '/',
        startOfLine: true,
        // Only in plain paragraphs, not inside code blocks or headings.
        allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name === 'paragraph',
        items: ({ query }) => {
          const allowed = this.options.blocks();
          return rankBlockItems(query, loadBlockUsage(), this.options.titles).filter(
            (item) => !allowed || allowed.includes(item.id),
          );
        },
        command: ({ props }) => choose(props),
        render: () => ({
          onStart: (props) => {
            range = props.range;
            store.set({
              open: true,
              items: props.items,
              index: 0,
              rect: props.clientRect?.() ?? null,
            });
          },
          onUpdate: (props) => {
            range = props.range;
            store.set({
              open: true,
              items: props.items,
              index: 0,
              rect: props.clientRect?.() ?? null,
            });
          },
          onKeyDown: ({ event }) => {
            const current = store.get();
            if (!current.open) return false;
            const count = current.items.length;
            if (event.key === 'Escape') {
              store.close();
              return true;
            }
            if (count === 0) return false;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              const step = event.key === 'ArrowDown' ? 1 : -1;
              store.set({ ...current, index: (current.index + step + count) % count });
              return true;
            }
            if (event.key === 'Enter') {
              choose(current.items[current.index]);
              return true;
            }
            return false;
          },
          onExit: () => {
            range = null;
            store.close();
          },
        }),
      }),
    ];
  },
});
