import { SITE_URL } from './site-url';

/**
 * Whether cookies the server and the browser set carry the Secure flag: wherever Quire is served
 * over HTTPS (its public address, NEXT_PUBLIC_SITE_URL), so a session or a choice never travels
 * in the clear. A developer's machine and the test runs are plain http://localhost, where the
 * flag would keep some browsers from storing them at all.
 */
export const SECURE_COOKIES = SITE_URL.startsWith('https:');

/** The same choice in the browser, from the page's own address (theme and time zone cookies). */
export const browserCookieSecure = () =>
  typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; secure' : '';
