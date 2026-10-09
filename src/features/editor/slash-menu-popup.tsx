'use client';

import {
  Code,
  Heading2,
  Heading3,
  Image,
  List,
  ListOrdered,
  type LucideIcon,
  MessageSquareQuote,
  Minus,
  Play,
  Quote,
  TableOfContents,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import type { BlockId } from './slash-items';
import type { SlashMenuStore } from './slash-menu';

const ICONS: Record<BlockId, LucideIcon> = {
  heading2: Heading2,
  heading3: Heading3,
  bulletList: List,
  orderedList: ListOrdered,
  quote: Quote,
  callout: MessageSquareQuote,
  divider: Minus,
  image: Image,
  code: Code,
  embed: Play,
  toc: TableOfContents,
};

const MENU_HEIGHT = 320;
const GAP = 8;

export function SlashMenuPopup({ store }: { store: SlashMenuStore }) {
  const t = useTranslations('Editor');
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the highlighted block visible while moving with the arrow keys.
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [state.index, state.open]);

  if (!state.open || !state.rect) return null;

  // Open above the caret when there is no room below it.
  const below = state.rect.bottom + GAP + MENU_HEIGHT <= window.innerHeight;
  const position = below
    ? { top: state.rect.bottom + GAP }
    : { bottom: window.innerHeight - state.rect.top + GAP };
  const left = Math.min(state.rect.left, window.innerWidth - 260 - 16);

  return (
    <div
      ref={listRef}
      role="listbox"
      className="motion-enter-dropdown fixed z-50 max-h-[320px] w-[260px] overflow-y-auto rounded-xl border border-line bg-canvas p-1.5 shadow-xl"
      style={{ ...position, left: Math.max(16, left) }}
    >
      {state.items.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted">{t('noBlocks')}</p>
      ) : (
        state.items.map((item, index) => {
          const Icon = ICONS[item.id];
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === state.index}
              // Keep focus in the editor so the typed "/query" range stays valid.
              onMouseDown={(event) => {
                event.preventDefault();
                store.choose(index);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${
                index === state.index ? 'bg-line/70' : 'hover:bg-line/40'
              }`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-muted">
                <Icon size={16} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{t(`blocks.${item.id}.title`)}</span>
                <span className="truncate text-xs text-muted">{t(`blocks.${item.id}.hint`)}</span>
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}
