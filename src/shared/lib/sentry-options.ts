import { scrubBreadcrumb, scrubEvent } from './sentry-scrub';

/**
 * Settings shared by the server, edge and browser setups. Reporting is on only when a DSN is
 * configured; without one, Sentry isn't initialized at all and sends nothing.
 */
export function sentryOptions(dsn: string | undefined) {
  return {
    dsn,
    enabled: !!dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    // A tenth of requests are timed (slow pages); every error is reported.
    tracesSampleRate: 0.1,
    // Never attach IP addresses, cookies or user details automatically.
    sendDefaultPii: false,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
