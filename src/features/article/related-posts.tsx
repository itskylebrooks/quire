import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';

import type { PostSummary } from '@features/posts/types';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';
import { postPath } from '@shared/lib/paths';

/** "Read next" at the end of an article: related posts from anyone, the author's own included. */
export function RelatedPosts({ posts }: { posts: PostSummary[] }) {
  const t = useTranslations('Article');
  const locale = useLocale();
  const timeZone = useTimeZone();
  if (posts.length === 0) return null;
  return (
    <section className="mt-12 border-t border-line pt-8" aria-labelledby="related-title">
      <h2 id="related-title" className="text-[22px] font-semibold">
        {t('readNext')}
      </h2>
      <ul className="mt-4 divide-y divide-line">
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={postPath(post.author.handle, post.slug)} className="group block py-4">
              <span className="block font-display text-[19px] font-semibold leading-snug group-hover:underline">
                {post.title || t('untitled')}
              </span>
              {post.excerpt && (
                <span className="mt-1 line-clamp-2 block font-serif text-[14px] font-light leading-relaxed text-muted">
                  {post.excerpt}
                </span>
              )}
              <span className="mt-1 block text-xs text-muted">
                {profileName(post.author)}
                {post.liveAt && (
                  <> · {formatPostDate(new Date(post.liveAt), { locale, timeZone })}</>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
