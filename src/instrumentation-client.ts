import * as Sentry from '@sentry/nextjs';

import { feedbackOptions } from '@shared/lib/feedback';
import { sentryOptions } from '@shared/lib/sentry-options';

// Errors in the browser (the editor, menus, dialogs), when NEXT_PUBLIC_SENTRY_DSN is set. They
// go to /monitoring on Quire's own domain, which forwards them to Sentry (next.config.mjs), so
// ad blockers don't hide them and the content security policy stays "self only". The same
// connection carries feedback people send from the account menu (features/shell/feedback.ts):
// the bundled form, since the lazily loaded one would fetch code from Sentry's own servers.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    ...sentryOptions(dsn),
    integrations: [Sentry.feedbackIntegration(feedbackOptions)],
  });
}

export const onRouterTransitionStart = dsn ? Sentry.captureRouterTransitionStart : () => {};
