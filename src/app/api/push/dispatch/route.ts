import { dispatchPush } from '@features/push/dispatch';
import { screenQueued } from '@features/screening/screen';
import { isCronRequest } from '@shared/lib/cron-auth';
import { cronMonitor } from '@shared/lib/cron-monitor';
import { reportError } from '@shared/lib/report-error';

export const dynamic = 'force-dynamic';

/**
 * Sends notifications that are due: scheduled ones (new posts that went live later) and any a
 * request didn't get to. Called every minute by a cron with `Authorization: Bearer $CRON_SECRET`
 * (see docs/push.md). The same minute checks the links of anything no request checked
 * (src/features/screening), so that needs no cron of its own.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response('Unauthorized', { status: 401 });
  return Response.json(
    await cronMonitor('push-dispatch', '* * * * *', async () => {
      const [push, screened] = await Promise.all([
        dispatchPush({ limit: 500 }),
        screenQueued().catch((error: unknown) => {
          reportError('screening-sweep', error);
          return 0;
        }),
      ]);
      return { ...push, screened };
    }),
  );
}
