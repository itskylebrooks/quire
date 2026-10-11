import 'server-only';

import { after } from 'next/server';

import { reportError } from '@shared/lib/report-error';

import { dispatchPush } from './dispatch';

/**
 * Push whatever the current request just caused (a follow, a comment…), right after the
 * response is sent, so nobody waits for it. Scheduled notifications and retries are picked up
 * by /api/push/dispatch (a cron).
 */
export function pushSoon() {
  after(async () => {
    try {
      await dispatchPush();
    } catch (error) {
      reportError('push-dispatch', error);
    }
  });
}
