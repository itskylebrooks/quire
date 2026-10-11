'use client';

import { Node, mergeAttributes } from '@tiptap/core';
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import {
  type Embed,
  PROVIDER_NAMES,
  embedPageUrl,
  parseEmbed,
  validEmbed,
} from '@features/embeds/providers';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    embed: {
      /** Insert an embed; without one, an empty block that asks for a link. */
      insertEmbed: (embed?: Embed) => ReturnType;
    };
  }
}

/** The editor shows a card (frames would steal focus while writing); readers get the player. */
function EmbedView({ node, updateAttributes, selected }: NodeViewProps) {
  const t = useTranslations('Editor');
  const embed = validEmbed(node.attrs);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (embed) {
    return (
      <NodeViewWrapper
        className={`embed-card${selected ? ' is-selected' : ''}`}
        data-drag-handle
        contentEditable={false}
      >
        <span className="text-sm font-semibold">{PROVIDER_NAMES[embed.provider]}</span>
        <a
          href={embedPageUrl(embed)}
          target="_blank"
          rel="noopener noreferrer"
          className="truncate text-sm text-muted hover:text-ink"
        >
          {embedPageUrl(embed)}
        </a>
      </NodeViewWrapper>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseEmbed(value);
    if (!parsed) {
      setError(t('embedInvalid'));
      return;
    }
    updateAttributes({ ...parsed, extra: parsed.extra ?? null, start: parsed.start ?? null });
  };

  return (
    <NodeViewWrapper className="embed-card" contentEditable={false}>
      <form onSubmit={submit} className="w-full">
        <input
          autoFocus
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder={t('embedPlaceholder')}
          aria-label={t('embedLabel')}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted"
        />
        {error && <p className="mt-1 text-xs text-danger error-mark">{error}</p>}
      </form>
    </NodeViewWrapper>
  );
}

export const EmbedNode = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      provider: { default: null },
      id: { default: null },
      extra: { default: null },
      start: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-embed]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-embed': '' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedView);
  },

  addCommands() {
    return {
      insertEmbed:
        (embed) =>
        ({ commands }) =>
          commands.insertContent([
            { type: this.name, attrs: embed ? { ...embed } : {} },
            { type: 'paragraph' },
          ]),
    };
  },
});
