import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

import { absoluteUrl } from '@shared/lib/site-url';

/**
 * What a signed link does: stop new-post emails from one blog, all new-post emails, the weekly
 * digest, or the daily replies email (for accounts); drop or confirm an email-only subscription
 * (`u` is then the subscriber's id, not an account's).
 */
export type UnsubscribeScope =
  `blog:${string}` | 'posts' | 'digest' | 'activity' | 'sub' | 'confirm';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isScope = (value: unknown): value is UnsubscribeScope =>
  value === 'posts' ||
  value === 'digest' ||
  value === 'activity' ||
  value === 'sub' ||
  value === 'confirm' ||
  (typeof value === 'string' && value.startsWith('blog:') && UUID.test(value.slice(5)));

function secret(): string | null {
  return process.env.EMAIL_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

const sign = (key: string, user: string, scope: UnsubscribeScope) =>
  createHmac('sha256', key).update(`unsubscribe:${user}:${scope}`).digest('base64url');

/** The signature for an unsubscribe link: links work without signing in, and only for that person. */
export function unsubscribeToken(user: string, scope: UnsubscribeScope): string {
  const key = secret();
  if (!key) throw new Error('EMAIL_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is not set');
  return sign(key, user, scope);
}

export function verifyUnsubscribe(user: unknown, scope: unknown, token: unknown): boolean {
  const key = secret();
  if (!key || typeof user !== 'string' || !UUID.test(user) || !isScope(scope)) return false;
  if (typeof token !== 'string') return false;
  const expected = Buffer.from(sign(key, user, scope));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The query string an unsubscribe link carries. */
export function unsubscribeQuery(user: string, scope: UnsubscribeScope): string {
  return new URLSearchParams({ u: user, s: scope, t: unsubscribeToken(user, scope) }).toString();
}

/** The page people land on from an email (it asks before changing anything). */
export const unsubscribePageUrl = (user: string, scope: UnsubscribeScope) =>
  absoluteUrl(`/email/unsubscribe?${unsubscribeQuery(user, scope)}`);

/** Where a new email subscriber confirms their address. */
export const confirmUrl = (subscriber: string) =>
  absoluteUrl(`/email/confirm?${unsubscribeQuery(subscriber, 'confirm')}`);

/** RFC 8058 one-click unsubscribe, for mail apps' own "Unsubscribe" button. */
export const oneClickUrl = (user: string, scope: UnsubscribeScope) =>
  absoluteUrl(`/api/email/unsubscribe?${unsubscribeQuery(user, scope)}`);
