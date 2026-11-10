'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';

import { Modal } from '@shared/ui/modal';

import { deleteAccount } from './actions';

/** Settings: download your data, or delete the account. */
export function YourData({ handle }: { handle: string }) {
  const t = useTranslations('YourData');
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted">{t('exportText')}</p>
        {/* A plain link: the browser downloads it, and nothing prefetches it. */}
        <a
          href="/settings/export"
          download
          className="mt-4 block w-full rounded-xl bg-line/50 px-5 py-2.5 text-center text-[15px] font-medium transition-colors hover:bg-line/80"
        >
          {t('download')}
        </a>
      </div>
      <div>
        <p className="text-sm text-muted">{t('deleteText')}</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 w-full rounded-xl bg-danger/10 px-5 py-2.5 text-[15px] font-medium text-danger transition-colors hover:bg-danger-fill hover:text-on-danger"
        >
          <Trash2 size={15} aria-hidden className="mr-2 inline align-[-3px]" />
          {t('delete')}
        </button>
      </div>
      <DeleteAccountDialog open={open} onClose={() => setOpen(false)} handle={handle} />
    </div>
  );
}

function DeleteAccountDialog({
  open,
  onClose,
  handle,
}: {
  open: boolean;
  onClose: () => void;
  handle: string;
}) {
  const titleId = useId();
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      role="alertdialog"
      className="max-w-md"
    >
      <DeleteAccountForm titleId={titleId} handle={handle} onClose={onClose} />
    </Modal>
  );
}

function DeleteAccountForm({
  titleId,
  handle,
  onClose,
}: {
  titleId: string;
  handle: string;
  onClose: () => void;
}) {
  const t = useTranslations('YourData');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const matches = typed.trim().replace(/^@/, '').toLowerCase() === handle.toLowerCase();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!matches) return;
    startTransition(async () => {
      // On success the action redirects home, signed out.
      const result = await deleteAccount(typed);
      if (result && !result.ok) setError(result.error);
    });
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
      <h2 id={titleId} className="text-lg font-semibold">
        {t('confirmTitle')}
      </h2>
      <p className="mt-2 text-sm text-muted">{t('confirmText')}</p>
      <label className="mt-4 block text-sm">
        <span>{t.rich('typeHandle', { handle, b: (chunks) => <strong>{chunks}</strong> })}</span>
        <input
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
          data-autofocus
          autoComplete="off"
          spellCheck={false}
          className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger error-mark">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-4 py-2 text-sm hover:bg-line/50"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={!matches || pending}
          className="rounded-lg bg-danger-fill px-4 py-2 text-sm font-medium text-on-danger disabled:opacity-50"
        >
          <Trash2 size={15} aria-hidden className="mr-2 inline align-[-3px]" />
          {pending ? t('deleting') : t('delete')}
        </button>
      </div>
    </form>
  );
}
