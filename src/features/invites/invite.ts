/**
 * Invite links: /invite/<token>. Each account has one, with a random token that lasts 7 days and
 * admits 20 people; "New link" replaces it. Joining through one asks you to be friends and
 * follows you; you accept or decline like any friend request. While Quire is invite-only
 * (features/legal/operator.ts), a link is also the only way to a blog of one's own.
 */
export const invitePath = (token: string) => `/invite/${token}`;

/** Who invited this browser, from the invite page until its new account is set up. */
export const INVITE_COOKIE = 'quire-invite';

/** How long a link works, and how many may join through it. */
export const INVITE_DAYS = 7;
export const INVITE_USES = 20;

/** 128 random bits, base64url: 22 characters. */
export const isInviteToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value);
