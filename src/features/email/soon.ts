import 'server-only';

import { after } from 'next/server';

import { reportError } from '@shared/lib/report-error';

import { dispatchEmail } from './dispatch';

/**
 * Send the emails a just-published post is due, right after the response, so followers hear
 * at once. Scheduled posts and anything missed are picked up by /api/email/dispatch (a cron).
 */
export function emailSoon() {
  after(async () => {
    try {
      await dispatchEmail();
    } catch (error) {
      reportError('email-dispatch', error);
    }
  });
}
