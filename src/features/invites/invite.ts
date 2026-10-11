/**
 * Invite links: /@you/invite. Joining through one asks you to be friends and follows you; you
 * accept or decline like any friend request, so the link grants nothing by itself.
 */
export const invitePath = (handle: string) => `/@${handle}/invite`;

/** Who invited this browser, from the invite page until its new account is set up. */
export const INVITE_COOKIE = 'quire-invite';
