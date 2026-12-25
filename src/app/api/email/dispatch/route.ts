import { dispatchEmail } from '@features/email/dispatch';
import { isCronRequest } from '@shared/lib/cron-auth';
import { cronMonitor, cronStep } from '@shared/lib/cron-monitor';

export const dynamic = 'force-dynamic';
// Five minutes, whatever the host's default is: cron-monitor.ts counts on it.
export const maxDuration = 300;

/**
 * Sends emails that are due: new posts (when they go live) and weekly digests. Called every few
 * minutes by a cron with `Authorization: Bearer $CRON_SECRET` (see docs/email.md).
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response('Unauthorized', { status: 401 });
  return Response.json(
    await cronMonitor('email-dispatch', '*/5 * * * *', () =>
      cronStep('email-send', dispatchEmail()),
    ),
  );
}
