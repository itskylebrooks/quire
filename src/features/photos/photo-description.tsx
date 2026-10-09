'use client';

import type { JSONContent } from '@tiptap/core';
import { useTranslations } from 'next-intl';
import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import { renderMarks } from '@features/posts/render-marks';

/**
 * A description's blocks: paragraphs and lists, with line breaks and marks. Collapsed, line breaks
 * are spaces (and CSS runs the blocks together), so the few lines shown are all words.
 */
function render(node: JSONContent, key: number, collapsed: boolean): ReactNode {
  const children = (node.content ?? []).map((child, index) => render(child, index, collapsed));
  switch (node.type) {
    case 'text':
      return <Fragment key={key}>{renderMarks(node.text ?? '', node.marks)}</Fragment>;
    case 'hardBreak':
      return collapsed ? ' ' : <br key={key} />;
    case 'paragraph':
      return children.length > 0 ? <p key={key}>{children}</p> : null;
    case 'bulletList':
      return <ul key={key}>{children}</ul>;
    case 'orderedList':
      return <ol key={key}>{children}</ol>;
    case 'listItem':
      return <li key={key}>{children}</li>;
    default:
      return children.length > 0 ? <Fragment key={key}>{children}</Fragment> : null;
  }
}

/**
 * A photo post's description. In feeds it shows a few lines and opens in place with "more", so
 * the whole post can be read without leaving the feed; on the post page it's shown whole.
 */
export function PhotoDescription({ body, clamp = false }: { body: JSONContent; clamp?: boolean }) {
  const t = useTranslations('Photos');
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (clamp && el) setOverflows(el.scrollHeight > el.clientHeight + 1);
  }, [clamp, body]);

  const clamped = clamp && !expanded;
  return (
    <div>
      <div
        ref={ref}
        className={`photo-description font-serif font-light leading-relaxed ${
          clamp ? 'text-[15px]' : 'text-[18px]'
        } ${clamped ? 'photo-description-clamped line-clamp-3' : ''}`}
      >
        {(body.content ?? []).map((node, index) => render(node, index, clamped))}
      </div>
      {clamped && overflows && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-0.5 text-[15px] text-muted hover:text-ink"
        >
          {t('more')}
        </button>
      )}
    </div>
  );
}
