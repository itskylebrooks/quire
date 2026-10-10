/**
 * What error reports may carry. Everything sent to Sentry passes through `scrubEvent` first:
 * no email addresses, cookies, auth headers or IP addresses; no signed tokens or keys in
 * addresses; no request bodies (which could hold post or comment text). Pure, so the unit
 * tests pin it and both the browser and the server share it.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Query parameters that are credentials: unsubscribe/confirm links (u, s, t), keys, codes. */
const SECRET_PARAMS = ['u', 's', 't', 'key', 'code', 'token', 'access_token', 'refresh_token'];
/** Headers that identify or authenticate someone. */
const SECRET_HEADERS =
  /^(cookie|set-cookie|authorization|x-quire-post-link|x-forwarded-for|x-real-ip|cf-connecting-ip)$/i;

export const REDACTED = '[redacted]';

/** An address with credential parameters blanked out (left as is if it isn't one). */
export function scrubUrl(value: string): string {
  try {
    const url = new URL(value, 'http://x.invalid');
    let changed = false;
    for (const name of SECRET_PARAMS) {
      if (url.searchParams.has(name)) {
        url.searchParams.set(name, REDACTED);
        changed = true;
      }
    }
    if (!changed) return scrubText(value);
    const out = url.toString();
    return value.startsWith('http') ? out : out.replace('http://x.invalid', '');
  } catch {
    return scrubText(value);
  }
}

/** Text with email addresses removed. */
export const scrubText = (value: string) => value.replace(EMAIL, '[email]');

type Headers = Record<string, string | undefined>;
type Frame = {
  vars?: unknown;
  context_line?: string;
  pre_context?: string[];
  post_context?: string[];
};
type Exception = { value?: string; stacktrace?: { frames?: Frame[] } };
type Breadcrumb = { message?: string; data?: Record<string, unknown> };

/** The parts of a Sentry event this file touches (kept loose so it doesn't depend on the SDK). */
export type ScrubbableEvent = {
  message?: string;
  user?: Record<string, unknown>;
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    headers?: Headers;
    data?: unknown;
    env?: unknown;
  };
  exception?: { values?: Exception[] };
  breadcrumbs?: Breadcrumb[];
  /** Feedback people send: the message is theirs to give; the page address is scrubbed. */
  contexts?: { feedback?: { url?: string } & Record<string, unknown> } & Record<string, unknown>;
  extra?: Record<string, unknown>;
  transaction?: string;
};

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  // Who: an opaque id at most (Sentry sets none unless asked to).
  if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  if (event.request) {
    const request = event.request;
    if (request.url) request.url = scrubUrl(request.url);
    delete request.query_string;
    delete request.cookies;
    delete request.data;
    delete request.env;
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SECRET_HEADERS.test(name)) delete request.headers[name];
        else if (name.toLowerCase() === 'referer' && request.headers[name]) {
          request.headers[name] = scrubUrl(request.headers[name]!);
        }
      }
    }
  }
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
    for (const frame of exception.stacktrace?.frames ?? []) {
      // Local variables could hold anything a function was working on (a post, an address).
      delete frame.vars;
      // The surrounding source lines are Quire's code, but scrub them the same way regardless.
      if (frame.context_line) frame.context_line = scrubText(frame.context_line);
      if (frame.pre_context) frame.pre_context = frame.pre_context.map(scrubText);
      if (frame.post_context) frame.post_context = frame.post_context.map(scrubText);
    }
  }
  const feedback = event.contexts?.feedback;
  if (feedback?.url) feedback.url = scrubUrl(feedback.url);
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  if (event.extra) {
    event.extra = Object.fromEntries(
      Object.entries(event.extra).map(([key, value]) => [
        key,
        typeof value === 'string' ? scrubText(value) : value,
      ]),
    );
  }
  return event;
}

export function scrubBreadcrumb<T extends Breadcrumb>(breadcrumb: T): T {
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  if (breadcrumb.data) {
    for (const field of ['url', 'from', 'to']) {
      const value = breadcrumb.data[field];
      if (typeof value === 'string') breadcrumb.data[field] = scrubUrl(value);
    }
  }
  return breadcrumb;
}
