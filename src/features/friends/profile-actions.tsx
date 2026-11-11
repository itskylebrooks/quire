'use client';

import { Check, MessageCircle, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { conversationPath } from '@features/messages/types';
import { FollowButton } from '@features/social/follow-button';
import { Modal } from '@shared/ui/modal';

import type { FriendState } from './queries';
import { friendLooks, useFriend } from './use-friend';

/**
 * What you can do on someone's blog, in one row: Follow and Add friend side by side (the "…"
 * menu sits by the avatar, so the row is theirs). After asking, Requested (press to take it back). Friends follow each other,
 * so then Follow steps aside for a single Friends button, which asks before removing. When they
 * asked you, a blue line under the row says so, with Decline and Accept below it. Friends also
 * get Message, which opens the conversation (messages are between friends only).
 */
export function ProfileActions({
  profileId,
  handle,
  name,
  following,
  signedIn,
  friend,
  canBefriend,
}: {
  profileId: string;
  handle: string;
  name: string;
  following: boolean;
  signedIn: boolean;
  friend: FriendState;
  /** False for Quire's own account (nobody's friend), and when signed out. */
  canBefriend: boolean;
}) {
  const t = useTranslations('Friends');
  const { state, error, pending, send, accept, withdraw, remove } = useFriend(profileId, friend);
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();
  // Each button as wide as its label, the row shared out between them; a long language moves a
  // button to a second line rather than break a label.
  const sizing = 'flex-auto whitespace-nowrap px-3 py-2 text-sm';

  return (
    <div className="mt-4 space-y-2">
      {/* The buttons share the row; a language too long for it moves one to a second line. */}
      <div className="flex flex-wrap gap-2">
        {/* A friend request follows too; the button starts over when the page catches up. */}
        {state !== 'friends' && (
          <FollowButton
            key={String(following)}
            profileId={profileId}
            initiallyFollowing={following}
            signedIn={signedIn}
            size="row"
            className="flex-auto"
          />
        )}
        {canBefriend && state === 'none' && (
          <button
            type="button"
            onClick={send}
            disabled={pending}
            title={t('addTitle')}
            className={`${friendLooks.quiet} ${sizing}`}
          >
            <UserPlus size={15} aria-hidden /> {t('add')}
          </button>
        )}
        {canBefriend && state === 'sent' && (
          <button
            type="button"
            onClick={withdraw}
            disabled={pending}
            title={t('cancelRequest')}
            className={`${friendLooks.marked} ${sizing}`}
          >
            {t('requestSent')}
          </button>
        )}
        {canBefriend && state === 'friends' && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={pending}
            title={t('removeTitle')}
            className={`${friendLooks.marked} ${sizing}`}
          >
            <UserCheck size={15} aria-hidden /> {t('friendsButton')}
          </button>
        )}
        {canBefriend && state === 'friends' && (
          <Link
            href={conversationPath(handle)}
            title={t('messageTitle')}
            className={`${friendLooks.quiet} ${sizing}`}
          >
            <MessageCircle size={15} aria-hidden /> {t('message')}
          </Link>
        )}
      </div>
      {/* They asked you: a line in blue under the row, then Decline and Accept (the yes last). */}
      {canBefriend && state === 'received' && (
        <div className="pt-2">
          <p className="flex items-center gap-1.5 text-sm text-accent">
            <UserPlus size={15} aria-hidden /> {t('asksYou', { name })}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={withdraw}
              disabled={pending}
              className={`${friendLooks.quiet} ${sizing}`}
            >
              {t('decline')}
            </button>
            <button
              type="button"
              onClick={accept}
              disabled={pending}
              className={`${friendLooks.primary} ${sizing}`}
            >
              <Check size={15} aria-hidden /> {t('accept')}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-danger error-mark">{error}</p>}

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        labelledBy={titleId}
        role="alertdialog"
        className="max-w-sm"
      >
        <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
          <h2 id={titleId} className="text-lg font-semibold">
            {t('removeConfirmTitle', { name })}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('removeConfirmText')}</p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              data-autofocus
              onClick={() => setConfirming(false)}
              className="rounded-lg px-4 py-2 text-sm hover:bg-line/50"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                remove();
              }}
              className="rounded-lg bg-danger-fill px-4 py-2 text-sm font-medium text-on-danger"
            >
              <UserMinus size={15} aria-hidden className="mr-2 inline align-[-3px]" />
              {t('removeConfirm')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
