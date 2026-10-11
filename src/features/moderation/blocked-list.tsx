'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';

import { Avatar } from '@features/profiles/avatar';
import { type Profile, profileName } from '@features/profiles/types';
import { blogPath } from '@shared/lib/paths';
import { Modal } from '@shared/ui/modal';

import { setBlocked } from './actions';

/**
 * Settings: what blocking does, and a button (with how many) that opens the people you blocked.
 * Unblocking someone there keeps them in the list, with Undo, until the pop-up closes, so a
 * slip is easy to take back.
 */
export function BlockedList({ profiles }: { profiles: Profile[] }) {
  const t = useTranslations('Moderation');
  const titleId = useId();
  const [list, setList] = useState(profiles);
  const [unblocked, setUnblocked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const count = list.length - unblocked.size;

  const toggle = (profile: Profile) =>
    startTransition(async () => {
      const block = unblocked.has(profile.id);
      const result = await setBlocked(profile.id, block);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setUnblocked((current) => {
        const next = new Set(current);
        if (block) next.delete(profile.id);
        else next.add(profile.id);
        return next;
      });
    });

  const close = () => {
    setOpen(false);
    setError(null);
    setList((current) => current.filter((entry) => !unblocked.has(entry.id)));
    setUnblocked(new Set());
  };

  return (
    <div>
      <p className="text-sm text-muted">{t('blockedHint')}</p>
      {count === 0 ? (
        <p className="mt-4 text-[15px]">{t('noBlocked')}</p>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-line/50 px-5 py-2.5 text-[15px] font-medium transition-colors hover:bg-line/80"
        >
          {t('showBlocked')}
          <span className="rounded-full bg-canvas px-2 text-[13px] tabular-nums text-muted">
            {count}
          </span>
        </button>
      )}
      <Modal open={open} onClose={close} labelledBy={titleId} className="max-w-sm">
        <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {t('blockedTitle')}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={t('close')}
              className="-mr-1 text-muted hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
          <ul className="mt-3 max-h-[60vh] divide-y divide-line overflow-y-auto">
            {list.map((profile) => {
              const isUnblocked = unblocked.has(profile.id);
              return (
                <li key={profile.id} className="flex items-center gap-3 py-3">
                  <Avatar profile={profile} size={36} />
                  <Link
                    href={blogPath(profile.handle)}
                    className={`min-w-0 flex-1 ${isUnblocked ? 'opacity-50' : ''}`}
                  >
                    <span className="block truncate font-semibold">{profileName(profile)}</span>
                    <span className="block text-[13px] text-muted">@{profile.handle}</span>
                  </Link>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => toggle(profile)}
                    className="rounded-lg bg-line/50 px-3 py-1.5 text-sm font-medium transition-colors hover:bg-line/80 disabled:opacity-60"
                  >
                    {isUnblocked ? t('undo') : t('unblock')}
                  </button>
                </li>
              );
            })}
          </ul>
          {error && (
            <p role="alert" className="mt-2 text-sm text-danger error-mark">
              {error}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
