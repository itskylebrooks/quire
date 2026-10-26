import 'server-only';

import * as Sentry from '@sentry/nextjs';

/**
 * Something failed that nobody would see: a job run after the response (emails, pushes), a
 * cleanup after an account was deleted, a view not counted while the reader carries on.
 * Unhandled errors in requests are logged and reported by src/instrumentation.ts; this does the
 * same for work nothing else is watching, so a job that keeps failing shows up where someone
 * looks. One JSON line for the host's logs (log drains pick those up) and, when Sentry is set
 * up, a report, scrubbed like every other (src/shared/lib/sentry-scrub.ts). `where` names the
 * job; `details` are ids and counts, never text people wrote or addresses.
 */
export function reportError(
  where: string,
  error: unknown,
  details: Record<string, string | number | boolean> = {},
): void {
  // Supabase queries hand back their errors as plain objects ({ message, code, … }), not Errors.
  const message = (error as { message?: unknown } | null)?.message;
  const failure =
    error instanceof Error
      ? error
      : new Error(typeof message === 'string' ? message : String(error));
  console.error(
    JSON.stringify({
      level: 'error',
      at: new Date().toISOString(),
      where,
      message: failure.message,
      ...details,
    }),
  );
  if (process.env.SENTRY_DSN) {
    Sentry.captureException(failure, { tags: { where }, extra: details });
  }
}
