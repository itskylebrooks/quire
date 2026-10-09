import type { Profile } from '@features/profiles/types';

export type FollowList = 'followers' | 'following';

/** The lists dialog's tabs: Friends only on your own blog. */
export type FollowTab = FollowList | 'friends';

export type FollowEntry = {
  profile: Profile;
  viewerFollows: boolean;
  /** On the viewer's own friends list (only ever set on the viewer's own lists). */
  friend: boolean;
  /** Follows the viewer ("Follows you"). */
  followsYou: boolean;
};
