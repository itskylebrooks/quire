import type { PostAudience } from '@features/posts/types';

/** The two kinds of post a writer starts: from the camera, or from the pen. */
export type PostKind = 'photos' | 'writing';

const key = (kind: PostKind) => `quire-audience-${kind}`;

/**
 * The audience of the last post of this kind published on this device, or null before the
 * first one. Writers tend to share photos with one circle and words with another, so a new post
 * starts where the last of its kind went. It's kept per device, like the slash menu's usage:
 * a default to save a tap, not a setting worth syncing.
 */
export function lastAudience(kind: PostKind): PostAudience | null {
  try {
    const stored = localStorage.getItem(key(kind));
    // Anything else (a stray value, an older shape) reads as no memory: the post starts Public.
    return stored === 'public' || stored === 'friends' ? stored : null;
  } catch {
    return null;
  }
}

export function rememberAudience(kind: PostKind, audience: PostAudience): void {
  try {
    localStorage.setItem(key(kind), audience);
  } catch {
    // Storage unavailable (private mode, blocked): the next post simply starts Public.
  }
}
