import 'server-only';

import * as Sentry from '@sentry/nextjs';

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
    maxRuntime: 4,
    timezone: 'Etc/UTC',
  });
}
