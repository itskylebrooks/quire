'use client';

import { RefreshCw, Share, UserPlus, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react';

import { useShell } from '@features/shell/shell-context';
import { Modal } from '@shared/ui/modal';

import { type InviteLink, getInviteLink, newInviteLink } from './actions';
import { INVITE_USES } from './invite';

/**
 * Your invite link, to copy or share: one dialog for the whole app (in the root layout), opened
 * from the account pop-up, your blog and an empty home feed. Opening it makes a link if there
 * is none that still works; "New link" replaces the one there is.
 */
export function InviteDialog() {
  const t = useTranslations('Invite');
  const format = useFormatter();
  const { inviting, setInviting } = useShell();
  const titleId = useId();
  const [link, setLink] = useState<InviteLink | null>(null);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [pending, startTransition] = useTransition();
  // The address is the browser's own (production, a preview, or this machine).
  const url = link ? `${origin}${link.path}` : '';

  const renew = () =>
    startTransition(async () => {
      const result = await newInviteLink();
      if (result.ok) {
        setLink(result.link);
        setCopied(false);
      } else setError(result.error);
    });

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === 'function');
  }, []);
  useEffect(() => {
    if (!inviting) {
      setCopied(false);
      return;
    }
    setError(null);
    startTransition(async () => {
      const current = await getInviteLink();
      if (current) setLink(current);
      else {
        const result = await newInviteLink();
        if (result.ok) setLink(result.link);
        else setError(result.error);
      }
    });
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
            placeholder={pending && !link ? t('loading') : ''}
            onFocus={(event) => event.target.select()}
            data-autofocus
            className="mt-1.5 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </label>
        {link && (
          <p className="mt-2 text-xs text-muted">
            {t('validUntil', {
              date: format.dateTime(new Date(link.expiresAt), { dateStyle: 'medium' }),
              uses: link.uses,
              max: INVITE_USES,
            })}{' '}
            {t('newLinkHint')}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger error-mark">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={renew}
            disabled={pending}
            className="mr-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-muted hover:text-ink disabled:opacity-60"
          >
            <RefreshCw size={15} aria-hidden /> {t('newLink')}
          </button>
          {canShare && (
            <button
              type="button"
              disabled={!link}
              onClick={() =>
                void navigator.share({ title: 'Quire', text: t('shareText'), url }).catch(() => {})
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:border-ink/70 disabled:opacity-60"
            >
              <Share size={15} aria-hidden /> {t('share')}
            </button>
          )}
          <button
            type="button"
            disabled={!link}
            onClick={() => void copy()}
            className="rounded-lg bg-accent-fill px-5 py-2 text-sm font-medium text-on-accent disabled:opacity-60"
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
