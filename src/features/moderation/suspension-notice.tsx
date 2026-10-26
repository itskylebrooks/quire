import { getTranslations } from 'next-intl/server';

import { OPERATOR } from '@features/legal/operator';

import { getOwnSuspension } from './roles';
import { CONTENT_RULES, type ContentRule } from './schema';

/** Shown to a suspended person on every page: what's limited, why and until when. */
export async function SuspensionNotice() {
  const suspension = await getOwnSuspension();
  if (!suspension) return null;
  const [t, tRules] = await Promise.all([
    getTranslations('Suspension'),
    getTranslations('Moderation.reasons'),
  ]);
  const rule = (CONTENT_RULES as readonly string[]).includes(suspension.rule)
    ? (suspension.rule as ContentRule)
    : null;
  return (
    <div role="status" className="border-b border-danger/30 bg-danger/10 px-5 py-3 text-sm">
      <p className="mx-auto max-w-[760px]">
        {t.rich(suspension.until ? 'until' : 'indefinite', {
          b: (chunks) => <b>{chunks}</b>,
          date: suspension.until ? new Date(suspension.until) : new Date(),
        })}{' '}
        {t('limits')}
        {rule && <> {t('rule', { rule: tRules(rule) })}</>}
        {suspension.reason && <> {t('reason', { reason: suspension.reason })}</>}{' '}
        {t('appeal', { email: OPERATOR.contact })}
      </p>
    </div>
  );
}
