import type { Profile } from '@features/profiles/types';

export type FollowList = 'followers' | 'following';

export type FollowEntry = { profile: Profile; viewerFollows: boolean };
