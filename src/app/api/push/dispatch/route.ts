import { dispatchPush } from '@features/push/dispatch';
import { isCronRequest } from '@shared/lib/cron-auth';
import { cronMonitor } from '@shared/lib/cron-monitor';

export const dynamic = 'force-dynamic';

/**
 * Sends notifications that are due: scheduled ones (new posts that went live later) and any a
 * request didn't get to. Called every minute by a cron with `Authorization: Bearer $CRON_SECRET`
 * (see docs/push.md).
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response('Unauthorized', { status: 401 });
  return Response.json(
    await cronMonitor('push-dispatch', '* * * * *', () => dispatchPush({ limit: 500 })),
  );
}
