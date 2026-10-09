import type { JSONContent } from '@tiptap/core';
import type { ReactNode } from 'react';

/** Addresses a link or image may point to: the web, mail, this site, a place on the page. */
export const SAFE_URL = /^(https?:|mailto:|\/|#)/i;

/** Text with its marks (bold, italic, links…), as posts and photo descriptions show it. */
export function renderMarks(text: string, marks: JSONContent['marks'] = []): ReactNode {
  return marks.reduce<ReactNode>((child, mark) => {
    switch (mark.type) {
      case 'bold':
        return <strong>{child}</strong>;
      case 'italic':
        return <em>{child}</em>;
      case 'underline':
        return <u>{child}</u>;
      case 'strike':
        return <s>{child}</s>;
      case 'code':
        return <code>{child}</code>;
      case 'link': {
        const href = String(mark.attrs?.href ?? '');
        if (!SAFE_URL.test(href)) return child;
        // Protocol-relative links (//host/…) lead off-site too.
        const external = /^(https?:|\/\/)/i.test(href);
        return (
          <a
            href={href}
            {...(external ? { rel: 'noopener noreferrer nofollow', target: '_blank' } : {})}
          >
            {child}
          </a>
        );
      }
      default:
        return child;
    }
  }, text);
}
