'use client';

import { Ban } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';

import { Modal } from '@shared/ui/modal';

import { setBlocked } from './actions';

type Props = {
  open: boolean;
  onClose: () => void;
  profile: { id: string; handle: string };
  /** Whether the viewer blocks this person now (the dialog then offers to unblock). */
  blocked: boolean;
  onChange?: (blocked: boolean) => void;
};

export function BlockDialog({ open, onClose, profile, blocked, onChange }: Props) {
  const t = useTranslations('Moderation');
  const titleId = useId();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await setBlocked(profile.id, !blocked);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      onChange?.(result.blocked);
      onClose();
      router.refresh();
    });

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      role="alertdialog"
      className="max-w-sm"
    >
      <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
        <h2 id={titleId} className="text-lg font-semibold">
          {t(blocked ? 'unblockTitle' : 'blockTitle', { handle: profile.handle })}
        </h2>
        <p className="mt-2 text-sm text-muted">{blocked ? t('unblockText') : t('blockText')}</p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger error-mark">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            data-autofocus
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm hover:bg-line/50"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={pending}
            className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${
              blocked ? 'bg-ink text-canvas' : 'bg-danger-fill text-on-danger'
            }`}
          >
            {!blocked && <Ban size={15} aria-hidden className="mr-2 inline align-[-3px]" />}
            {blocked ? t('unblock') : t('block')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
