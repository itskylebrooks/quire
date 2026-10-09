import 'server-only';

/** Cloudflare's endpoint that says whether a Turnstile token came from a person. */
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Whether the bot check is switched on: it needs a secret (and the box needs a site key). */
export const turnstileOn = () => !!process.env.TURNSTILE_SECRET_KEY;

/**
 * Whether a token from the Turnstile widget is good: issued for this action, not used before,
 * and (when known) to the same address. Without a secret the check is off and everything passes,
 * so a local setup and the tests need no keys. When Cloudflare can't be reached the answer is no:
 * this guards sending email, and a short outage is better than a flood.
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  action: string,
  address?: string,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (address && address !== 'unknown') body.set('remoteip', address);
  try {
    const response = await fetch(SITEVERIFY, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean; action?: string };
    return result.success === true && (result.action ?? action) === action;
  } catch {
    return false;
  }
}
