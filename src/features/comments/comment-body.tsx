import Link from 'next/link';

import { blogPath } from '@shared/lib/paths';

import { segmentComment } from './comment-text';

/** A comment's text with clickable links and @mentions of real blogs. */
export function CommentBody({ body, mentions }: { body: string; mentions: string[] }) {
  const segments = segmentComment(body, new Set(mentions));
  return (
    <p className="mt-2 whitespace-pre-wrap break-words font-serif text-[15px] font-light leading-relaxed">
      {segments.map((segment, index) =>
        segment.type === 'link' ? (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
            className="text-accent underline-offset-2 hover:underline"
          >
            {segment.text}
          </a>
        ) : segment.type === 'mention' ? (
          <Link
            key={index}
            href={blogPath(segment.handle)}
            className="font-medium text-accent hover:underline"
          >
            {segment.text}
          </Link>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </p>
  );
}
