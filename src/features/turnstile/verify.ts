import 'server-only';

/**
 * Check a Turnstile token with Cloudflare, for forms Quire guards itself (the sign-in form's
 * tokens go to Supabase instead). Without TURNSTILE_SECRET_KEY there is no check and anything
 * passes; with it, a missing or bad token fails.
 */
export async function verifyTurnstile(token: string | null, remoteip?: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, ...(remoteip ? { remoteip } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}
