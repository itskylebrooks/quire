/**
 * Where to go after signing in. Only same-site paths are allowed: a single leading slash,
 * no second slash or backslash right after it (which browsers treat as another host), and no
 * control characters. Anything else falls back to the home page.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string' || next.length > 512) return '/';
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point.
  if (!/^\/(?![/\\])/.test(next) || /[\\\u0000-\u001f]/.test(next)) return '/';
  return next;
}
