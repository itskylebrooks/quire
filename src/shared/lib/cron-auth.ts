import 'server-only';

import { timingSafeEqual } from 'node:crypto';

/** Whether a request carries `Authorization: Bearer $CRON_SECRET` (never true without one set). */
export function isCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  return (
    !!secret &&
    given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  );
}
