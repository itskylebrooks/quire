import type { JSONContent } from '@tiptap/core';
import { useTranslations } from 'next-intl';
import { type CSSProperties, Fragment, type ReactNode } from 'react';

import { DEFAULT_CALLOUT_COLOR, isCalloutColor } from '@features/editor/callout-colors';

import { EmbedFrame } from '@features/embeds/embed-frame';
import { PROVIDER_NAMES, embedPageUrl, validEmbed } from '@features/embeds/providers';

import { imageSize } from '@shared/lib/image-variants';
import { publicPhotoUrl } from '@shared/lib/media-path';

import { isAnchor } from './anchors';
import { SAFE_URL, renderMarks } from './render-marks';
import { collectHeadings, type HeadingAnchor } from './headings';

/** How wide images show in the text column, for picking a copy. */
const TEXT_SIZES = '(min-width: 760px) 680px, 100vw';

type Context = {
  headings: HeadingAnchor[];
  /** Index of the next top-level heading, so each gets its precomputed id. */
  headingIndex: { value: number };
  t: ReturnType<typeof useTranslations<'PostBody'>>;
  /** A public post: its photos straight from storage (publicPhotoUrl). */
  publicFiles: boolean;
};

function alignStyle(node: JSONContent): CSSProperties | undefined {
  const align = node.attrs?.textAlign;
  return align === 'center' || align === 'right' ? { textAlign: align } : undefined;
}

function renderChildren(node: JSONContent, ctx: Context, topLevel = false): ReactNode {
  return (node.content ?? []).map((child, index) => (
    <Fragment key={index}>{renderNode(child, ctx, topLevel)}</Fragment>
  ));
}

function renderNode(node: JSONContent, ctx: Context, topLevel = false): ReactNode {
  // Top-level blocks carry their anchor as id, so "copy link to this block" lands on them.
  const id = topLevel && isAnchor(node.attrs?.anchor) ? node.attrs.anchor : undefined;
  switch (node.type) {
    case 'doc':
      return renderChildren(node, ctx, true);
    case 'text':
      return renderMarks(node.text ?? '', node.marks);
    case 'paragraph':
      return (
        <p id={id} style={alignStyle(node)}>
          {renderChildren(node, ctx)}
        </p>
      );
    case 'heading': {
      // Only top-level headings are anchored (and listed in the table of contents).
      const hasText = (node.content ?? []).some((child) => (child.text ?? '').trim());
      const anchor = topLevel && hasText ? ctx.headings[ctx.headingIndex.value++] : undefined;
      const Tag = node.attrs?.level === 3 ? 'h3' : 'h2';
      return (
        <Tag id={anchor?.id ?? id} style={alignStyle(node)}>
          {renderChildren(node, ctx)}
          {anchor && (
            <a href={`#${anchor.id}`} className="heading-link" aria-label="Link to this section">
              #
            </a>
          )}
        </Tag>
      );
    }
    case 'bulletList':
      return <ul id={id}>{renderChildren(node, ctx)}</ul>;
    case 'orderedList':
      return (
        <ol id={id} start={Number(node.attrs?.start) > 1 ? Number(node.attrs?.start) : undefined}>
          {renderChildren(node, ctx)}
        </ol>
      );
    case 'listItem':
      return <li>{renderChildren(node, ctx)}</li>;
    case 'blockquote':
      return <blockquote id={id}>{renderChildren(node, ctx)}</blockquote>;
    case 'horizontalRule':
      return <hr />;
    case 'hardBreak':
      return <br />;
    case 'codeBlock':
      return (
        <pre id={id}>
          <code>{renderChildren(node, ctx)}</code>
        </pre>
      );
    case 'callout': {
      const color = isCalloutColor(node.attrs?.color) ? node.attrs.color : DEFAULT_CALLOUT_COLOR;
      return (
        <aside id={id} className={`callout callout-${color}`}>
          {renderChildren(node, ctx)}
        </aside>
      );
    }
    case 'tableOfContents':
      return ctx.headings.length === 0 ? null : (
        <nav className="toc" aria-label={ctx.t('contents')}>
          <p className="toc-title">{ctx.t('contents')}</p>
          <ol>
            {ctx.headings.map((heading) => (
              <li key={heading.id} className={heading.level === 3 ? 'toc-sub' : undefined}>
                <a href={`#${heading.id}`}>{heading.text}</a>
              </li>
            ))}
          </ol>
        </nav>
      );
    case 'image': {
      const stored = String(node.attrs?.src ?? '');
      if (!SAFE_URL.test(stored)) return null;
      const src = ctx.publicFiles ? publicPhotoUrl(stored) : stored;
      const caption = node.attrs?.title ? String(node.attrs.title) : null;
      const size = imageSize(node.attrs, stored, ctx.publicFiles ? publicPhotoUrl : undefined);
      return (
        <figure id={id}>
          {/* Author images come from arbitrary hosts, so next/image's allowlist does not fit. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={String(node.attrs?.alt ?? '')}
            width={size.width ?? undefined}
            height={size.height ?? undefined}
            srcSet={size.srcSet}
            sizes={size.srcSet ? TEXT_SIZES : undefined}
            loading="lazy"
          />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }
    case 'embed': {
      const embed = validEmbed(node.attrs);
      if (!embed) return null;
      const name = PROVIDER_NAMES[embed.provider];
      return (
        <figure id={id} className="embed">
          <EmbedFrame embed={embed} title={ctx.t('embedTitle', { name })} />
          <figcaption>
            <a href={embedPageUrl(embed)} target="_blank" rel="noopener noreferrer nofollow">
              {ctx.t('openOn', { name })}
            </a>
          </figcaption>
        </figure>
      );
    }
    default:
      return null;
  }
}

export function PostBody({
  content,
  publicFiles = false,
}: {
  content: JSONContent;
  /** The post is public: its photos can come straight from storage. */
  publicFiles?: boolean;
}) {
  const t = useTranslations('PostBody');
  const ctx: Context = {
    headings: collectHeadings(content),
    headingIndex: { value: 0 },
    t,
    publicFiles,
  };
  return <div className="prose-post">{renderNode(content, ctx)}</div>;
}
