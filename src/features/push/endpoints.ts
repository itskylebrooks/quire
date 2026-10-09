/**
 * The browsers' push services. The server POSTs to every endpoint it sends to, so anything
 * else is refused (the database checks the same list when a device registers).
 */
const PUSH_SERVICE =
  /^([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;

/** `allowLocal`: tests deliver to a fake push service on this machine. */
export function isAllowedPushEndpoint(endpoint: string, { allowLocal = false } = {}): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (
    allowLocal &&
    url.protocol === 'https:' &&
    (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
  ) {
    return true;
  }
  return url.protocol === 'https:' && !url.port && !url.username && PUSH_SERVICE.test(url.hostname);
}
