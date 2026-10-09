import type { JSONContent } from '@tiptap/core';

import { DEFAULT_CALLOUT_COLOR, isCalloutColor } from '@features/editor/callout-colors';
import { PROVIDER_NAMES, embedPageUrl, validEmbed } from '@features/embeds/providers';

import { absoluteUrl } from '@shared/lib/site-url';

import { collectHeadings } from './headings';

// Same document, as an HTML string, for places React cannot render into (RSS). Mirrors
// post-body.tsx: escaped text, safe link targets only, embeds as plain links.

const SAFE_URL = /^(https?:|mailto:|\/|#)/i;

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function marks(text: string, list: JSONContent['marks'] = []): string {
  return list.reduce((html, mark) => {
    switch (mark.type) {
      case 'bold':
        return `<strong>${html}</strong>`;
      case 'italic':
        return `<em>${html}</em>`;
      case 'underline':
        return `<u>${html}</u>`;
      case 'strike':
        return `<s>${html}</s>`;
      case 'code':
        return `<code>${html}</code>`;
      case 'link': {
        const href = String(mark.attrs?.href ?? '');
        return SAFE_URL.test(href) ? `<a href="${escape(href)}">${html}</a>` : html;
      }
      default:
        return html;
    }
  }, escape(text));
}

/** `labels`: words the HTML itself needs, in the reader's language. */
export function renderDocHtml(
  doc: JSONContent,
  labels: { contents: string } = { contents: 'Contents' },
): string {
  const headings = collectHeadings(doc);
  let headingIndex = 0;

  const children = (node: JSONContent, top = false): string =>
    (node.content ?? []).map((child) => render(child, top)).join('');

  const render = (node: JSONContent, top = false): string => {
    switch (node.type) {
      case 'text':
        return marks(node.text ?? '', node.marks);
      case 'paragraph':
        return `<p>${children(node)}</p>`;
      case 'heading': {
        const tag = node.attrs?.level === 3 ? 'h3' : 'h2';
        const hasText = (node.content ?? []).some((child) => (child.text ?? '').trim());
        const anchor = top && hasText ? headings[headingIndex++] : undefined;
        return `<${tag}${anchor ? ` id="${escape(anchor.id)}"` : ''}>${children(node)}</${tag}>`;
      }
      case 'bulletList':
        return `<ul>${children(node)}</ul>`;
      case 'orderedList': {
        const start = Number(node.attrs?.start);
        return `<ol${start > 1 ? ` start="${start}"` : ''}>${children(node)}</ol>`;
      }
      case 'listItem':
        return `<li>${children(node)}</li>`;
      case 'blockquote':
        return `<blockquote>${children(node)}</blockquote>`;
      case 'horizontalRule':
        return '<hr/>';
      case 'hardBreak':
        return '<br/>';
      case 'codeBlock':
        return `<pre><code>${children(node)}</code></pre>`;
      case 'callout': {
        const color = isCalloutColor(node.attrs?.color) ? node.attrs.color : DEFAULT_CALLOUT_COLOR;
        return `<aside class="callout callout-${color}">${children(node)}</aside>`;
      }
      case 'tableOfContents':
        return headings.length
          ? `<nav><p>${escape(labels.contents)}</p><ol>${headings.map((h) => `<li><a href="#${escape(h.id)}">${escape(h.text)}</a></li>`).join('')}</ol></nav>`
          : '';
      case 'image': {
        const given = String(node.attrs?.src ?? '');
        if (!SAFE_URL.test(given)) return '';
        // Emails and feed readers live elsewhere: photos need their full address.
        const src = given.startsWith('/') ? absoluteUrl(given) : given;
        const caption = node.attrs?.title
          ? `<figcaption>${escape(String(node.attrs.title))}</figcaption>`
          : '';
        return `<figure><img src="${escape(src)}" alt="${escape(String(node.attrs?.alt ?? ''))}"/>${caption}</figure>`;
      }
      case 'gallery': {
        // A photo post's photos, one under another (mail apps and feed readers have no carousel).
        const photos = Array.isArray(node.attrs?.photos) ? node.attrs.photos : [];
        return photos
          .map((photo: Record<string, unknown>) => {
            const given = String(photo.src ?? '');
            if (!SAFE_URL.test(given)) return '';
            const src = given.startsWith('/') ? absoluteUrl(given) : given;
            return `<figure><img src="${escape(src)}" alt="${escape(String(photo.alt ?? ''))}"/></figure>`;
          })
          .join('');
      }
      case 'embed': {
        const embed = validEmbed(node.attrs);
        if (!embed) return '';
        return `<p><a href="${escape(embedPageUrl(embed))}">View on ${PROVIDER_NAMES[embed.provider]}</a></p>`;
      }
      default:
        return top ? '' : children(node);
    }
  };

  return children(doc, true);
}
