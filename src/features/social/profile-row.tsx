import Link from 'next/link';

import { Avatar } from '@features/profiles/avatar';
import { type Profile, profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';

import { FollowButton } from './follow-button';

type Props = {
  profile: Profile;
  viewerFollows: boolean;
  viewerId: string | null;
};

/** A blog in a list: avatar, name, handle, bio and a follow button (hidden on your own row). */
export function ProfileRow({ profile, viewerFollows, viewerId }: Props) {
  return (
    <li className="flex items-start gap-3 border-b border-line px-6 py-4">
      <Link href={blogPath(profile.handle)} tabIndex={-1} aria-hidden>
        <Avatar profile={profile} size={44} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          href={blogPath(profile.handle)}
          className="block truncate font-semibold hover:underline"
        >
          {profileName(profile)}
        </Link>
        <p className="truncate text-sm text-muted">@{profile.handle}</p>
        {profile.bio && <p className="mt-1 line-clamp-2 text-[15px] leading-snug">{profile.bio}</p>}
      </div>
      {viewerId !== profile.id && (
        <FollowButton
          profileId={profile.id}
          initiallyFollowing={viewerFollows}
          signedIn={!!viewerId}
          size="sm"
        />
      )}
    </li>
  );
}
