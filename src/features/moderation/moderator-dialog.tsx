'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, useTransition } from 'react';

import type { ActionResult } from '@shared/lib/action-result';
import { Modal } from '@shared/ui/modal';

import { CONTENT_RULES, type ContentRule } from './schema';

export type SuspendDays = 1 | 7 | 30 | null;

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  /** Ask how long (suspensions). */
  withDuration?: boolean;
  /**
   * A decision that restricts someone: it names the rule it rests on and needs a reason, and the
   * person affected sees both (the statement of reasons). Without it, the reason is optional and
   * goes to the log only.
   */
  withRule?: boolean;
  onConfirm: (
    reason: string,
    days: SuspendDays,
    removeComments: boolean,
    rule: ContentRule | null,
  ) => Promise<ActionResult>;
  onDone?: () => void;
};

const DURATIONS: SuspendDays[] = [1, 7, 30, null];

/** A moderator's decision, with a reason the person affected will see. */
export function ModeratorDialog(props: Props) {
  const titleId = useId();
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      labelledBy={titleId}
      role="alertdialog"
      className="max-w-md"
    >
      <ModeratorForm {...props} titleId={titleId} />
    </Modal>
  );
}

function ModeratorForm({
  titleId,
  onClose,
  title,
  description,
  confirmLabel,
  danger,
  withDuration,
  withRule,
  onConfirm,
  onDone,
}: Props & { titleId: string }) {
  const t = useTranslations('Moderation');
  const [reason, setReason] = useState('');
  const [rule, setRule] = useState<ContentRule | null>(null);
  const [days, setDays] = useState<SuspendDays>(7);
  const [removeComments, setRemoveComments] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (withRule && !rule) {
      setError(t('chooseRule'));
      return;
    }
    if (withRule && !reason.trim()) {
      setError(t('reasonNeeded'));
      return;
    }
    startTransition(async () => {
      const result = await onConfirm(reason, days, removeComments, withRule ? rule : null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onClose();
      onDone?.();
    });
  };

  const chip = (on: boolean) =>
    `cursor-pointer rounded-full border px-3 py-1 text-sm ${
      on ? 'border-accent text-accent' : 'border-line text-muted'
    }`;

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-sm text-muted">{description}</p>
      {withDuration && (
        <fieldset className="mt-4 flex flex-wrap gap-2">
          <legend className="mb-2 text-sm font-medium">{t('howLong')}</legend>
          {DURATIONS.map((value) => (
            <label key={value ?? 'lifted'} className={chip(days === value)}>
              <input
                type="radio"
                name="days"
                className="sr-only"
                checked={days === value}
                onChange={() => setDays(value)}
              />
              {value === null ? t('untilLifted') : t('days', { count: value })}
            </label>
          ))}
        </fieldset>
      )}
      {withDuration && (
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={removeComments}
            onChange={(event) => setRemoveComments(event.target.checked)}
            className="accent-accent-fill"
          />
          {t('alsoRemoveComments')}
        </label>
      )}
      {withRule && (
        <fieldset className="mt-4 flex flex-wrap gap-2">
          <legend className="mb-2 text-sm font-medium">{t('rule')}</legend>
          {CONTENT_RULES.map((value) => (
            <label key={value} className={chip(rule === value)}>
              <input
                type="radio"
                name="rule"
                className="sr-only"
                checked={rule === value}
                onChange={() => {
                  setRule(value);
                  setError(null);
                }}
              />
              {t(`reasons.${value}`)}
            </label>
          ))}
        </fieldset>
      )}
      <label className="mt-4 block text-sm">
        <span className="font-medium">{t('reason')}</span>{' '}
        <span className="text-muted">{withRule ? t('reasonHintRequired') : t('reasonHint')}</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          rows={3}
          data-autofocus
          className="mt-1 w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60"
        />
      </label>
      {withRule && <p className="mt-2 text-xs text-muted">{t('statementNote')}</p>}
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
          className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${
            danger ? 'bg-danger-fill text-on-danger' : 'bg-ink text-canvas'
          }`}
        >
          {danger && <TriangleAlert size={15} aria-hidden className="mr-2 inline align-[-3px]" />}
          {pending ? t('working') : confirmLabel}
        </button>
      </div>
    </form>
  );
}
