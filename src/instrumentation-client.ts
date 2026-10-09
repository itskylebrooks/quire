import * as Sentry from '@sentry/nextjs';

import { sentryOptions } from '@shared/lib/sentry-options';

// Errors in the browser (the editor, menus, dialogs), when NEXT_PUBLIC_SENTRY_DSN is set. They
// go to /monitoring on Quire's own domain, which forwards them to Sentry (next.config.mjs), so
// ad blockers don't hide them and the content security policy stays "self only".
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) Sentry.init(sentryOptions(dsn));

export const onRouterTransitionStart = dsn ? Sentry.captureRouterTransitionStart : () => {};
