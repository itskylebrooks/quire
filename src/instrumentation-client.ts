import { sentryOptions } from '@shared/lib/sentry-options';

// Errors in the browser (the editor, menus, dialogs), when NEXT_PUBLIC_SENTRY_DSN is set. They
// go to /monitoring on Quire's own domain, which forwards them to Sentry (next.config.mjs), so
// ad blockers don't hide them and the content security policy stays "self only". The same
// connection carries feedback people send from the account menu (features/shell/feedback.ts);
// its form is Quire's own chunk, loaded when it's first opened, since the one Sentry lazily
// loads would fetch code from Sentry's own servers.
//
// Sentry's own code is a third of a megabyte, so it's loaded only when there is a DSN, and only
// once the page has settled: an import at the top here put it in every page's code, parsed on
// every cold open of the installed app, with nothing to send it to.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

type RouterTransition = (href: string, navigationType: string) => void;
let routerTransition: RouterTransition | undefined;

if (dsn) {
  const start = () =>
    import('@sentry/nextjs').then((Sentry) => {
      Sentry.init(sentryOptions(dsn));
      routerTransition = Sentry.captureRouterTransitionStart;
    });
  // Safari has no requestIdleCallback.
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(() => void start(), { timeout: 3000 });
  } else {
    window.setTimeout(() => void start(), 1500);
  }
}

export const onRouterTransitionStart: RouterTransition = (href, navigationType) => {
  routerTransition?.(href, navigationType);
};
