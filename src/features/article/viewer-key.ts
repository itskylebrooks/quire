import { createHmac } from 'node:crypto';

/** User agents of crawlers and link-preview fetchers, which should not count as readers. */
const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|curl|wget|python|headless/i;

export const isBot = (userAgent: string) => !userAgent || BOT.test(userAgent);

/**
 * A stable key for "this reader": the account for signed-in readers, otherwise a keyed hash of
 * network address and browser, so the raw address is never stored and cannot be reversed.
 */
export function viewerKey(input: {
  userId: string | null;
  ip: string;
  userAgent: string;
  secret: string;
}): string {
  if (input.userId) return `u:${input.userId}`;
  const digest = createHmac('sha256', input.secret)
    .update(`${input.ip}|${input.userAgent}`)
    .digest('hex');
  return `a:${digest.slice(0, 40)}`;
}
