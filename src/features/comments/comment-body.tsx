import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { blogPath } from '@shared/lib/paths';

import { type Mentions, segmentComment } from './comment-text';

/**
 * A comment's text with clickable links and @mentions of real blogs, each under the account's
 * current handle. A mention of a deleted account says so, and leads nowhere.
 */
export function CommentBody({ body, mentions }: { body: string; mentions: Mentions }) {
  const t = useTranslations('Comments');
  const segments = segmentComment(body, mentions);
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
          segment.handle ? (
            <Link
              key={index}
              href={blogPath(segment.handle)}
              className="font-medium text-accent hover:underline"
            >
              @{segment.handle}
            </Link>
          ) : (
            <span key={index} className="text-muted">
              {t('deletedMention')}
            </span>
          )
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </p>
  );
}
