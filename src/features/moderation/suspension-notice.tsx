import { getTranslations } from 'next-intl/server';

import { getOwnSuspension } from './roles';

/** Shown to a suspended person on every page: what's limited, why and until when. */
export async function SuspensionNotice() {
  const suspension = await getOwnSuspension();
  if (!suspension) return null;
  const t = await getTranslations('Suspension');
  return (
    <div role="status" className="border-b border-red-500/30 bg-red-500/10 px-5 py-3 text-sm">
      <p className="mx-auto max-w-[760px]">
        {t.rich(suspension.until ? 'until' : 'indefinite', {
          b: (chunks) => <b>{chunks}</b>,
          date: suspension.until ? new Date(suspension.until) : new Date(),
        })}{' '}
        {t('limits')}
        {suspension.reason && <> {t('reason', { reason: suspension.reason })}</>}
      </p>
    </div>
  );
}
