'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { Avatar } from '@features/profiles/avatar';
import { type Profile, profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';

import { setBlocked } from './actions';

/** Settings: the people you blocked, each with an Unblock button. */
export function BlockedList({ profiles }: { profiles: Profile[] }) {
  const t = useTranslations('Moderation');
  const [list, setList] = useState(profiles);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (list.length === 0) {
    return <p className="text-sm text-muted">{t('noBlocked')}</p>;
  }

  const unblock = (profile: Profile) =>
    startTransition(async () => {
      const result = await setBlocked(profile.id, false);
      if (result.ok) {
        setList((current) => current.filter((entry) => entry.id !== profile.id));
        setError(null);
      } else setError(result.error);
    });

  return (
    <div>
      <ul className="divide-y divide-line">
        {list.map((profile) => (
          <li key={profile.id} className="flex items-center gap-3 py-3">
            <Avatar profile={profile} size={36} />
            <Link href={blogPath(profile.handle)} className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{profileName(profile)}</span>
              <span className="block text-[13px] text-muted">@{profile.handle}</span>
            </Link>
            <button
              type="button"
              disabled={pending}
              onClick={() => unblock(profile)}
              className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70 disabled:opacity-60"
            >
              {t('unblock')}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger error-mark">
          {error}
        </p>
      )}
    </div>
  );
}
