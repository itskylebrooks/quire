import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';

import type { PostSummary } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { postPath } from '@shared/lib/paths';
import { formatPostDate } from '@shared/lib/format-date';

/**
 * Beside the home feed: the posts that have waited longest on the reader's Read later list, up
 * to five, each in its own frame with who wrote it, when, and how long it takes to read. Nothing at all
 * when the list is empty (no nudge to fill it).
 */
export function ReadLaterStrip({ posts }: { posts: PostSummary[] }) {
  const t = useTranslations('Saved');
  const tCard = useTranslations('PostCard');
  const locale = useLocale();
  const timeZone = useTimeZone();
  if (posts.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">
        <Link href="/saved" className="hover:underline">
          {t('title')}
        </Link>
      </h2>
      <ul className="mt-3 space-y-2">
        {posts.map((post) => (
          <li key={post.id}>
            <Link
              href={postPath(post.author.handle, post.slug)}
              className="block rounded-xl border border-line px-3.5 py-3 transition-colors hover:border-ink/40"
            >
              <span className="line-clamp-2 font-display text-[15px] font-semibold leading-snug">
                {post.title || tCard('untitled')}
              </span>
              <span className="mt-1 block truncate text-[13px] text-muted">
                {[
                  profileName(post.author),
                  post.liveAt && formatPostDate(new Date(post.liveAt), { locale, timeZone }),
                  // How long it takes, photos and short posts too: this is a reading list.
                  tCard('minRead', { count: post.readingMinutes }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
