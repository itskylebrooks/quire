'use client';

import { EyeOff, UserX } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';

import {
  dismissReports,
  moderateComment,
  moderateMessage,
  moderatePost,
  suspendAccount,
} from './moderator-actions';
import { ModeratorDialog } from './moderator-dialog';
import type { QueueItem } from './queue';
import { REPORT_REASONS, type ReportReason } from './schema';

type Dialog = 'hide' | 'restore' | 'dismiss' | 'suspend' | null;

export function QueueItemCard({ item }: { item: QueueItem }) {
  const t = useTranslations('Moderation');
  const locale = useLocale();
  const timeZone = useTimeZone();
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const { preview } = item;
  const state = preview && preview.kind !== 'profile' ? preview.state : 'visible';
  const author = preview?.kind === 'profile' ? preview.profile : preview ? preview.author : null;

  const button = 'rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70';
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded bg-line/70 px-1.5 py-0.5 text-xs font-medium uppercase tracking-wide">
          {t(`kinds.${item.targetType}`)}
        </span>
        {item.reports > 0 && (
          <>
            <span className="font-semibold">{t('reports', { count: item.reports })}</span>
            <span className="text-muted">
              ·{' '}
              {item.reasons
                .map((reason) =>
                  (REPORT_REASONS as readonly string[]).includes(reason)
                    ? t(`reasons.${reason as ReportReason}`)
                    : reason,
                )
                .join(', ')}
            </span>
          </>
        )}
        {item.flags.length > 0 && (
          <span className="font-semibold">
            {item.reports > 0 && '· '}
            {t('automaticCheck')}
          </span>
        )}
        <span className="ml-auto text-xs text-muted" suppressHydrationWarning>
          {formatPostDate(new Date(item.lastAt), { locale, timeZone })}
        </span>
      </div>

      {!preview ? (
        <p className="mt-3 text-sm italic text-muted">{t('goneItem')}</p>
      ) : (
        <Link href={preview.href} className="mt-3 block rounded-lg bg-line/30 p-3 hover:bg-line/50">
          {author && (
            <span className="mb-1.5 flex items-center gap-2 text-sm">
              <Avatar profile={author} size={22} />
              <span className="font-semibold">{profileName(author)}</span>
              <span className="text-muted">@{author.handle}</span>
              {preview.kind === 'profile' && preview.suspended && (
                <span className="text-danger">· {t('suspended')}</span>
              )}
            </span>
          )}
          {preview.kind === 'post' && (
            <>
              <span className="block font-semibold">{preview.title || t('untitled')}</span>
              <span className="mt-0.5 line-clamp-2 block text-sm text-muted">
                {preview.excerpt}
              </span>
            </>
          )}
          {(preview.kind === 'comment' || preview.kind === 'message') && (
            <span className="line-clamp-4 block whitespace-pre-line text-[15px]">
              {preview.body || <i className="text-muted">{t('noText')}</i>}
            </span>
          )}
          {preview.kind === 'profile' && preview.profile.bio && (
            <span className="line-clamp-2 block text-sm text-muted">{preview.profile.bio}</span>
          )}
          {state !== 'visible' && (
            <span className="mt-1.5 block text-xs font-medium text-danger">
              {state === 'pending' ? t('stateHidden') : t('stateRemoved')}
            </span>
          )}
        </Link>
      )}

      {item.flags.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-muted">
          {item.flags.map((flag) => (
            <li key={`${flag.check}:${flag.url}`} className="border-l-2 border-danger/40 pl-2">
              {t(`checks.${flag.check}`)}: <span className="break-all text-ink">{flag.url}</span>
            </li>
          ))}
        </ul>
      )}

      {item.details.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-muted">
          {item.details.map((detail, index) => (
            <li key={index} className="border-l-2 border-line pl-2">
              {detail}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {item.targetType !== 'profile' && preview && state !== 'removed' && (
          <button
            type="button"
            className={`${button} text-danger`}
            onClick={() => setDialog('hide')}
          >
            <EyeOff size={15} aria-hidden className="mr-2 inline align-[-3px]" />
            {item.targetType === 'post'
              ? t('hidePost')
              : item.targetType === 'message'
                ? t('removeMessage')
                : t('removeComment')}
          </button>
        )}
        {item.targetType !== 'profile' && state !== 'visible' && (
          <button type="button" className={button} onClick={() => setDialog('restore')}>
            {t('restore')}
          </button>
        )}
        {author && !(preview?.kind === 'profile' && preview.suspended) && (
          <button
            type="button"
            className={`${button} text-danger`}
            onClick={() => setDialog('suspend')}
          >
            <UserX size={15} aria-hidden className="mr-2 inline align-[-3px]" />
            {t('suspendHandle', { handle: author.handle })}
          </button>
        )}
        <button type="button" className={button} onClick={() => setDialog('dismiss')}>
          {item.reports > 0 ? t('dismissReports') : t('dismissCheck')}
        </button>
      </div>

      <ModeratorDialog
        open={dialog === 'hide'}
        onClose={() => setDialog(null)}
        onDone={() => router.refresh()}
        danger
        withRule
        title={
          item.targetType === 'post'
            ? t('hidePostTitle')
            : item.targetType === 'message'
              ? t('removeMessageTitle')
              : t('removeCommentTitle')
        }
        description={
          item.targetType === 'post'
            ? t('hidePostQueueText')
            : item.targetType === 'message'
              ? t('removeMessageText')
              : t('removeCommentText')
        }
        confirmLabel={
          item.targetType === 'post'
            ? t('hidePost')
            : item.targetType === 'message'
              ? t('removeMessage')
              : t('removeComment')
        }
        onConfirm={(reason, _days, _comments, rule) =>
          item.targetType === 'post'
            ? moderatePost(item.targetId, true, reason, rule)
            : item.targetType === 'message'
              ? moderateMessage(Number(item.targetId), true, reason, rule)
              : moderateComment(Number(item.targetId), true, reason, rule)
        }
      />
      <ModeratorDialog
        open={dialog === 'restore'}
        onClose={() => setDialog(null)}
        onDone={() => router.refresh()}
        title={t('restoreItTitle')}
        description={t('restoreItText')}
        confirmLabel={t('restore')}
        onConfirm={(reason) =>
          item.targetType === 'post'
            ? moderatePost(item.targetId, false, reason)
            : item.targetType === 'message'
              ? moderateMessage(Number(item.targetId), false, reason)
              : moderateComment(Number(item.targetId), false, reason)
        }
      />
      {author && (
        <ModeratorDialog
          open={dialog === 'suspend'}
          onClose={() => setDialog(null)}
          onDone={() => router.refresh()}
          danger
          withDuration
          withRule
          title={t('suspendTitle', { handle: author.handle })}
          description={t('suspendQueueText')}
          confirmLabel={t('suspend')}
          onConfirm={(reason, days, removeComments, rule) =>
            suspendAccount(author.id, days, reason, removeComments, rule)
          }
        />
      )}
      <ModeratorDialog
        open={dialog === 'dismiss'}
        onClose={() => setDialog(null)}
        onDone={() => router.refresh()}
        title={t('dismissTitle')}
        description={t('dismissText')}
        confirmLabel={t('dismiss')}
        onConfirm={(reason) => dismissReports(item.targetType, item.targetId, reason)}
      />
    </li>
  );
}
