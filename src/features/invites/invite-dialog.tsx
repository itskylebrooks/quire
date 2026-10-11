'use client';

import { Share, UserPlus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { useShell } from '@features/shell/shell-context';
import { Modal } from '@shared/ui/modal';

import { invitePath } from './invite';

/**
 * Your invite link, to copy or share: one dialog for the whole app (in the root layout), opened
 * from the account pop-up, your blog and an empty home feed.
 */
export function InviteDialog({ handle }: { handle: string }) {
  const t = useTranslations('Invite');
  const { inviting, setInviting } = useShell();
  const titleId = useId();
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  // The address is the browser's own (production, a preview, or this machine).
  useEffect(() => {
    setUrl(`${window.location.origin}${invitePath(handle)}`);
    setCanShare(typeof navigator.share === 'function');
  }, [handle]);
  useEffect(() => {
    if (!inviting) setCopied(false);
  }, [inviting]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked: the link is in the field to copy by hand.
    }
  };

  return (
    <Modal
      open={inviting}
      onClose={() => setInviting(false)}
      labelledBy={titleId}
      className="max-w-md"
    >
      <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold">
            {t('open')}
          </h2>
          <button
            type="button"
            onClick={() => setInviting(false)}
            aria-label={t('close')}
            className="-mr-1 text-muted hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">{t('dialogText')}</p>
        <label className="mt-5 block">
          <span className="text-sm font-medium">{t('linkLabel')}</span>
          <input
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
            data-autofocus
            className="mt-1.5 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </label>
        <div className="mt-5 flex justify-end gap-3">
          {canShare && (
            <button
              type="button"
              onClick={() =>
                void navigator.share({ title: 'Quire', text: t('shareText'), url }).catch(() => {})
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:border-ink/70"
            >
              <Share size={15} aria-hidden /> {t('share')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void copy()}
            className="rounded-lg bg-accent-fill px-5 py-2 text-sm font-medium text-on-accent"
          >
            {copied ? t('copied') : t('copy')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Opens the invite dialog (closing a header pop-up first). */
export function InviteButton({ className, children }: { className: string; children?: ReactNode }) {
  const t = useTranslations('Invite');
  const { setInviting, closePanel } = useShell();
  return (
    <button
      type="button"
      onClick={() => {
        closePanel();
        setInviting(true);
      }}
      className={className}
    >
      {children ?? (
        <>
          <UserPlus size={16} aria-hidden /> {t('open')}
        </>
      )}
    </button>
  );
}
