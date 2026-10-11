'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';

import { Modal } from '@shared/ui/modal';

import { reportContent } from './actions';
import { REPORT_REASONS, type ReportReason, type ReportTarget } from './schema';

type Props = {
  open: boolean;
  onClose: () => void;
  target: { type: ReportTarget; id: string };
  /** What is being reported, as in "Report this post". */
  subject: string;
};

export function ReportDialog({ open, onClose, target, subject }: Props) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} className="max-w-md">
      <ReportForm titleId={titleId} target={target} subject={subject} onClose={onClose} />
    </Modal>
  );
}

function ReportForm({
  titleId,
  target,
  subject,
  onClose,
}: Omit<Props, 'open'> & { titleId: string }) {
  const t = useTranslations('Moderation');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason) {
      setError(t('chooseReason'));
      return;
    }
    startTransition(async () => {
      const result = await reportContent({
        targetType: target.type,
        targetId: target.id,
        reason,
        details,
      });
      if (result.ok) setSent(true);
      else setError(result.error);
    });
  };

  if (sent) {
    return (
      <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
        <h2 id={titleId} className="text-lg font-semibold">
          {t('thanks')}
        </h2>
        <p className="mt-2 text-sm text-muted">{t('thanksText')}</p>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-canvas"
          >
            {t('close')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
      <h2 id={titleId} className="text-lg font-semibold">
        {t('reportTitle', { subject })}
      </h2>
      <fieldset className="mt-4 space-y-1">
        <legend className="sr-only">{t('reason')}</legend>
        {REPORT_REASONS.map((value) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-[15px] hover:bg-line/40"
          >
            <input
              type="radio"
              name="reason"
              value={value}
              checked={reason === value}
              onChange={() => {
                setReason(value);
                setError(null);
              }}
              className="accent-accent-fill"
            />
            {t(`reasons.${value}`)}
          </label>
        ))}
      </fieldset>
      <label className="mt-4 block text-sm">
        <span className="text-muted">{t('details')}</span>
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          maxLength={1000}
          rows={3}
          className="mt-1 w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger error-mark">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-4 py-2 text-sm hover:bg-line/50"
        >
          {t('cancel')}
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-canvas disabled:opacity-60"
        >
          {pending ? t('sending') : t('send')}
        </button>
      </div>
    </form>
  );
}
