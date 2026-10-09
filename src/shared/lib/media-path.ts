/**
 * Post photos have a Quire address, `/media/<writer id>/<file>`, that never changes whichever
 * bucket the file is in (see src/app/media). Avatars keep their plain public address.
 */
export const MEDIA_PREFIX = '/media/';

const PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/;

export const isMediaPath = (path: string) => PATH.test(path);

export const mediaUrl = (path: string) => `${MEDIA_PREFIX}${path}`;

/** Every photo path a post's stored JSON mentions (content, preview and share images). */
export function mediaPathsIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\/media\/([0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120})/g)) {
    found.add(match[1]!);
  }
  return [...found];
}
