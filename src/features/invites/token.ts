import 'server-only';

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { isInviteToken } from './invite';

/**
 * The token in an invite link, and the two forms the database keeps: a hash to look it up by,
 * and an encrypted copy to show the link again. A copy of the database alone yields no working
 * link: the key is derived from a secret the server holds.
 */

/** 128 random bits, as they appear in the link. */
export const newInviteToken = () => randomBytes(16).toString('base64url');

/** What the database looks a link up by. */
export const hashInviteToken = (token: string) =>
  createHash('sha256').update(`quire-invite:${token}`).digest('hex');

function inviteKey(): Buffer | null {
  const secret = process.env.EMAIL_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHash('sha256').update(`quire-invite-key:${secret}`).digest() : null;
}

/** The token sealed for storage (AES-256-GCM): iv.ciphertext+tag, base64url. */
export function sealInviteToken(token: string): string | null {
  const key = inviteKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return `${iv.toString('base64url')}.${body.toString('base64url')}`;
}

/** The token back from storage, or null if it was sealed with another key or tampered with. */
export function openInviteToken(sealed: string): string | null {
  const key = inviteKey();
  const [iv, body] = sealed.split('.');
  if (!key || !iv || !body) return null;
  try {
    const bytes = Buffer.from(body, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(bytes.subarray(bytes.length - 16));
    const token = Buffer.concat([
      decipher.update(bytes.subarray(0, bytes.length - 16)),
      decipher.final(),
    ]).toString('utf8');
    return isInviteToken(token) ? token : null;
  } catch {
    return null;
  }
}
