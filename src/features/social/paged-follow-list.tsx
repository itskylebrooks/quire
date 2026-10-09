'use client';

import { LoadMore } from '@shared/ui/load-more';
import { type PageResult, usePagedList } from '@shared/ui/use-paged-list';

import { ProfileRow } from './profile-row';
import type { FollowEntry } from './types';

type Props = {
  initial: FollowEntry[];
  initialCursor: string | null;
  loadMore: (cursor: string) => Promise<PageResult<FollowEntry>>;
  viewerId: string | null;
  empty: string;
};

const keyOf = (entry: FollowEntry) => entry.profile.id;

export function PagedFollowList({ initial, initialCursor, loadMore, viewerId, empty }: Props) {
  const list = usePagedList({ initial, initialCursor, load: loadMore, keyOf });
  if (list.items.length === 0) return <p className="px-6 py-10 text-center text-muted">{empty}</p>;
  return (
    <>
      <ul>
        {list.items.map((entry) => (
          <ProfileRow
            key={entry.profile.id}
            profile={entry.profile}
            viewerFollows={entry.viewerFollows}
            viewerId={viewerId}
          />
        ))}
      </ul>
      <LoadMore
        hasMore={list.hasMore}
        status={list.status}
        onLoad={list.loadMore}
        sentinel={list.sentinel}
      />
    </>
  );
}
