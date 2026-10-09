'use client';

import Image from '@tiptap/extension-image';
import { type NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

const MAX_CAPTION = 300;
const MAX_ALT = 500;

/** An image with an editable caption (stored as `title`) and alt text, as readers will see it. */
function FigureView({ node, updateAttributes, selected }: NodeViewProps) {
  const t = useTranslations('Editor');
  const [altOpen, setAltOpen] = useState(false);
  const alt = (node.attrs.alt as string | null) ?? '';
  const caption = (node.attrs.title as string | null) ?? '';

  return (
    <NodeViewWrapper as="figure" className={`editor-figure${selected ? ' is-selected' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- author images come from any host */}
      <img src={node.attrs.src as string} alt={alt} draggable={false} data-drag-handle />
      <input
        value={caption}
        onChange={(event) =>
          updateAttributes({ title: event.target.value.slice(0, MAX_CAPTION) || null })
        }
        placeholder={t('captionPlaceholder')}
        aria-label={t('captionLabel')}
        className="figure-caption"
      />
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setAltOpen((open) => !open)}
          aria-expanded={altOpen}
          className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-ink"
        >
          {alt ? (
            <>
              {t('altText')} <Check size={12} aria-hidden />
              <span className="sr-only">{t('altAdded')}</span>
            </>
          ) : (
            t('addAlt')
          )}
        </button>
      </div>
      {altOpen && (
        <input
          autoFocus
          value={alt}
          onChange={(event) => updateAttributes({ alt: event.target.value.slice(0, MAX_ALT) })}
          onKeyDown={(event) => event.key === 'Enter' && setAltOpen(false)}
          placeholder={t('altPlaceholder')}
          aria-label={t('altText')}
          className="motion-reveal mt-2 w-full rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
      )}
    </NodeViewWrapper>
  );
}

/** Block images only (no data: URLs), rendered with the caption and alt-text controls. */
export const FigureImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Widths of the smaller copies stored next to the image (see image-variants.ts).
      variants: {
        default: null,
        parseHTML: (element) =>
          element
            .getAttribute('data-variants')
            ?.split(',')
            .map(Number)
            .filter((width) => width > 0) ?? null,
        renderHTML: (attributes) =>
          Array.isArray(attributes.variants) && attributes.variants.length > 0
            ? { 'data-variants': attributes.variants.join(',') }
            : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },
}).configure({ inline: false, allowBase64: false });
