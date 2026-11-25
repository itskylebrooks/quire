'use client';

import type { PostSummary } from '@features/posts/types';
import { LoadMore } from '@shared/ui/load-more';
import type { Page } from '@shared/lib/page';
import { usePagedList } from '@shared/ui/use-paged-list';

import { PostCard } from './post-card';

type Props = {
  initial: PostSummary[];
  initialCursor: string | null;
  /** A server action bound to this list's filters, taking the cursor. */
  loadMore: (cursor: string) => Promise<Page<PostSummary>>;
  empty: string;
  showPin?: boolean;
};

const keyOf = (post: PostSummary) => post.id;

export function PagedPostList({ initial, initialCursor, loadMore, empty, showPin }: Props) {
  const list = usePagedList({ initial, initialCursor, load: loadMore, keyOf });
  if (list.items.length === 0) return <p className="px-6 py-10 text-center text-muted">{empty}</p>;
  return (
    <>
      {list.items.map((post, index) =>
        // Posts that arrive with "load more" fade in; the first page comes with the page.
        index < initial.length ? (
          <PostCard
            key={post.feedKey ?? post.id}
            post={post}
            showPin={showPin}
            eager={index === 0}
          />
        ) : (
          <div key={post.feedKey ?? post.id} className="motion-appear">
            <PostCard post={post} showPin={showPin} />
          </div>
        ),
      )}
      <LoadMore
        hasMore={list.hasMore}
        status={list.status}
        onLoad={list.loadMore}
        sentinel={list.sentinel}
      />
    </>
  );
}
