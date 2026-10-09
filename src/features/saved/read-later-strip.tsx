import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { profileName } from '@features/profiles/types';
import { postPath } from '@shared/lib/paths';

import type { WaitingPost } from './queries';

/**
 * Beside the home feed: the posts that have waited longest on the reader's Read later list, up
 * to five. Nothing at all when the list is empty (no nudge to fill it).
 */
export function ReadLaterStrip({ posts }: { posts: WaitingPost[] }) {
  const t = useTranslations('Saved');
  const tCard = useTranslations('PostCard');
  if (posts.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">
        <Link href="/saved" className="hover:underline">
          {t('title')}
        </Link>
      </h2>
      <ul className="mt-3 space-y-3.5">
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={postPath(post.author.handle, post.slug)} className="group block">
              <span className="line-clamp-2 font-display text-[15px] font-semibold leading-snug group-hover:underline">
                {post.title || tCard('untitled')}
              </span>
              <span className="mt-0.5 block truncate text-[13px] text-muted">
                {profileName(post.author)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
