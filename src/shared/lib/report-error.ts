import 'server-only';

import * as Sentry from '@sentry/nextjs';

/**
 * Something failed off the request path: a job run after the response (emails, pushes), a
 * cleanup after an account was deleted. Unhandled errors in requests are logged and reported by
 * src/instrumentation.ts; this does the same for work nothing else is watching, so a job that
 * keeps failing shows up where someone looks. One JSON line for the host's logs (log drains
 * pick those up) and, when Sentry is set up, a report, scrubbed like every other
 * (src/shared/lib/sentry-scrub.ts). `where` names the job; `details` are ids and counts, never
 * text people wrote or addresses.
 */
export function reportError(
  where: string,
  error: unknown,
  details: Record<string, string | number | boolean> = {},
): void {
  console.error(
    JSON.stringify({
      level: 'error',
      at: new Date().toISOString(),
      where,
      message: error instanceof Error ? error.message : String(error),
      ...details,
    }),
  );
  if (process.env.SENTRY_DSN) Sentry.captureException(error, { tags: { where }, extra: details });
}
