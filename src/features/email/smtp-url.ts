/** Mail servers on this machine (Mailpit in development and the tests), where TLS isn't needed. */
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * The SMTP address to connect with. In production, mail to another machine must be encrypted:
 * `smtps://` is TLS from the start; `smtp://` gets `requireTLS`, so the connection fails rather
 * than fall back to plain text if the server doesn't upgrade it (and `ignoreTLS` is dropped).
 * Sign-in codes and unsubscribe links travel in these emails.
 */
export function secureSmtpUrl(url: string, production: boolean): string {
  const parsed = new URL(url);
  if (!production || parsed.protocol !== 'smtp:' || LOCAL.has(parsed.hostname)) return url;
  parsed.searchParams.delete('ignoreTLS');
  parsed.searchParams.set('requireTLS', 'true');
  return parsed.toString();
}
