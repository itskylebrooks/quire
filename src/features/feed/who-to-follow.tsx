import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { Suggestion } from '@features/posts/queries';
import { profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { FollowButton } from '@features/social/follow-button';

type Props = {
  suggestions: Suggestion[];
  followedIds: Set<string>;
  signedIn: boolean;
};

export function WhoToFollow({ suggestions, followedIds, signedIn }: Props) {
  const t = useTranslations('Home');
  if (suggestions.length === 0) return null;
  return (
    <section>
      <h2 className="text-lg font-bold">{t('whoToFollow')}</h2>
      <ul className="mt-4 divide-y divide-line">
        {suggestions.map(({ profile, followers, reason }) => (
          <li key={profile.id} className="py-4">
            <div className="flex items-center gap-3">
              <Avatar profile={profile} size={40} />
              <Link href={blogPath(profile.handle)} className="min-w-0 flex-1">
                <p className="truncate font-semibold">{profileName(profile)}</p>
                <p className="text-[13px] text-muted">
                  {reason === 'mutual'
                    ? t('reasonMutual')
                    : reason === 'topic'
                      ? t('reasonTopic')
                      : t('followers', { count: followers })}
                </p>
              </Link>
              <FollowButton
                profileId={profile.id}
                initiallyFollowing={followedIds.has(profile.id)}
                signedIn={signedIn}
                size="sm"
              />
            </div>
            {profile.bio && (
              <p className="mt-2 line-clamp-2 text-[15px] leading-snug">{profile.bio}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
