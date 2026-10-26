'use client';

import { Ban, EyeOff, MoreHorizontal, UserX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';

import { useLoginHref } from '@shared/lib/use-login-href';
import { Popover } from '@shared/ui/popover';
import { useDismiss } from '@shared/ui/use-dismiss';

import { BlockDialog } from './block-dialog';
import { moderatePost, suspendAccount } from './moderator-actions';
import { ModeratorDialog } from './moderator-dialog';
import { ReportDialog } from './report-dialog';
import type { ReportTarget } from './schema';

type Props = {
  target: { type: Exclude<ReportTarget, 'comment'>; id: string };
  profile: { id: string; handle: string };
  initiallyBlocked: boolean;
  signedIn: boolean;
  /** Moderators also get "Hide post" or "Suspend". */
  moderator?: boolean;
  className?: string;
};

/** "…" on someone else's post or blog: report it, or block its author. */
export function ModerationMenu({
  target,
  profile,
  initiallyBlocked,
  signedIn,
  moderator = false,
  className,
}: Props) {
  const t = useTranslations('Moderation');
  const router = useRouter();
  const loginHref = useLoginHref();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'report' | 'block' | 'moderate' | null>(null);
  const [blocked, setBlockedState] = useState(initiallyBlocked);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const choose = (next: 'report' | 'block' | 'moderate') => {
    setOpen(false);
    if (signedIn) setDialog(next);
    else router.push(loginHref);
  };

  const item = 'block w-full rounded-md px-3 py-2 text-left hover:bg-line/50';
  return (
    <div ref={ref} className={`relative ${className ?? ''}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={t('more')}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink"
      >
        <MoreHorizontal size={18} />
      </button>
      <Popover open={open} placement="bottom-end" className="w-52 p-1.5 text-sm">
        <button type="button" className={item} onClick={() => choose('report')}>
          {target.type === 'post' ? t('reportPost') : t('reportBlog')}
        </button>
        <button
          type="button"
          className={`${item} ${blocked ? '' : 'text-danger'}`}
          onClick={() => choose('block')}
        >
          {!blocked && <Ban size={15} aria-hidden className="mr-2 inline align-[-3px]" />}
          {t(blocked ? 'unblockHandle' : 'blockHandle', { handle: profile.handle })}
        </button>
        {moderator && (
          <button
            type="button"
            className={`${item} border-t border-line text-danger`}
            onClick={() => choose('moderate')}
          >
            {target.type === 'post' ? (
              <EyeOff size={15} aria-hidden className="mr-2 inline align-[-3px]" />
            ) : (
              <UserX size={15} aria-hidden className="mr-2 inline align-[-3px]" />
            )}
            {target.type === 'post'
              ? t('hidePostModerator')
              : t('suspendHandle', { handle: profile.handle })}
          </button>
        )}
      </Popover>
      {moderator && (
        <ModeratorDialog
          open={dialog === 'moderate'}
          onClose={() => setDialog(null)}
          onDone={() => router.refresh()}
          danger
          withDuration={target.type !== 'post'}
          withRule
          title={
            target.type === 'post'
              ? t('hidePostTitle')
              : t('suspendTitle', { handle: profile.handle })
          }
          description={target.type === 'post' ? t('hidePostText') : t('suspendText')}
          confirmLabel={target.type === 'post' ? t('hidePost') : t('suspend')}
          onConfirm={(reason, days, removeComments, rule) =>
            target.type === 'post'
              ? moderatePost(target.id, true, reason, rule)
              : suspendAccount(profile.id, days, reason, removeComments, rule)
          }
        />
      )}
      <ReportDialog
        open={dialog === 'report'}
        onClose={() => setDialog(null)}
        target={target}
        subject={target.type === 'post' ? t('thisPost') : `@${profile.handle}`}
      />
      <BlockDialog
        open={dialog === 'block'}
        onClose={() => setDialog(null)}
        profile={profile}
        blocked={blocked}
        onChange={setBlockedState}
      />
    </div>
  );
}
