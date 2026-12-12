import * as Sentry from '@sentry/nextjs';
import type { Instrumentation } from 'next';

import { sentryOptions } from '@shared/lib/sentry-options';

/** Sentry on the server and in middleware, when SENTRY_DSN is set (docs/deploying.md). */
export function register() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(sentryOptions(dsn));
  }
}

/**
 * Every unhandled server error passes through here: logged as one JSON line (hosting log
 * drains pick those up) and reported to Sentry when it's configured.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  console.error(
    JSON.stringify({
      level: 'error',
      at: new Date().toISOString(),
      message: error instanceof Error ? error.message : String(error),
      digest: (error as { digest?: string }).digest,
      path: request.path.split('?')[0],
      method: request.method,
      route: context.routePath,
      kind: context.routeType,
    }),
  );
  if (process.env.SENTRY_DSN) Sentry.captureRequestError(error, request, context);
};
