import { OPERATOR } from '@features/legal/operator';

/**
 * Where to report a security problem (RFC 9116). Expires a year from the moment it's read, so it
 * never goes stale; the addresses come from the operator's details.
 */
export function GET() {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://quire.blog';
  const expires = new Date();
  expires.setFullYear(expires.getFullYear() + 1);
  const lines = [
    `Contact: mailto:${OPERATOR.abuse}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: en, de',
    `Canonical: ${site}/.well-known/security.txt`,
    `Policy: ${site}/rules`,
  ];
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
