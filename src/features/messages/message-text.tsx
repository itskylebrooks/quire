import { segmentComment } from '@features/comments/comment-text';

/**
 * A message's words: plain text with web addresses clickable, nothing else (no formatting, and
 * no @mentions: a handle in a message is just a handle).
 */
export function MessageText({ body }: { body: string }) {
  const segments = segmentComment(body, {});
  return (
    <>
      {segments.map((segment, index) =>
        segment.type === 'link' ? (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="underline underline-offset-2"
          >
            {segment.text}
          </a>
        ) : (
          <span key={index}>
            {segment.type === 'mention' ? `@${segment.handle}` : segment.text}
          </span>
        ),
      )}
    </>
  );
}
