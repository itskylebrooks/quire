import 'server-only';

import * as Sentry from '@sentry/nextjs';

/**
 * How long one part of a scheduled job may take: a little under the five minutes the host gives
 * the cron routes (their `maxDuration`), so the job can still say what it was waiting for.
 */
export const CRON_STEP_LIMIT_MS = 270_000;

/**
 * Run a scheduled job, checking in with Sentry when it's configured: Sentry then alerts if the
 * job fails, runs long, or stops being called at all (a broken cron sends no errors).
 */
export async function cronMonitor<T>(
  slug: string,
  crontab: string,
  job: () => Promise<T>,
): Promise<T> {
  if (!process.env.SENTRY_DSN) return job();
  return Sentry.withMonitor(slug, job, {
    schedule: { type: 'crontab', value: crontab },
    checkinMargin: 2,
    // The host's limit for the cron routes. A part that hangs fails by name before that
    // (cronStep); this is for a run that vanished without a word.
    maxRuntime: 5,
    timezone: 'Etc/UTC',
  });
}

/**
 * One named part of a scheduled job, given up on shortly before the host would stop the whole
 * function. A function stopped by the host leaves one line, "Task timed out", in logs that are
 * soon gone; this fails with an error that names the part, which reaches Sentry like any other
 * and marks the job's check-in as failed. The work itself isn't interrupted, only no longer
 * waited for.
 */
export async function cronStep<T>(
  name: string,
  work: Promise<T>,
  limitMs = CRON_STEP_LIMIT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${name} was still running after ${Math.round(limitMs / 1000)} s`)),
      limitMs,
    );
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}
