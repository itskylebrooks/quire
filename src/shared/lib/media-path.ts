/**
 * Post photos have a Quire address, `/media/<writer id>/<file>`, that never changes whichever
 * bucket the file is in (see src/app/media). Avatars keep their plain public address.
 */
export const MEDIA_PREFIX = '/media/';

/** Storage's bucket anyone may load from: photos of public posts and drafts, and avatars. */
export const PUBLIC_BUCKET = 'images';
/** Storage's bucket for the photos of Friends posts: read only through signed links. */
export const PRIVATE_BUCKET = 'post-images';

const PATH = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/;

export const isMediaPath = (path: string) => PATH.test(path);

export const mediaUrl = (path: string) => `${MEDIA_PREFIX}${path}`;

/**
 * A public post's photo straight from storage's own CDN instead of through /media, which costs a
 * trip to Quire's server (and a redirect) for every photo on every view. Only for posts that are
 * public: a Friends post's photos keep their /media address, which checks who's asking. Anything
 * else (another host, no Supabase configured) is left as it is.
 */
export function publicPhotoUrl(src: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !src.startsWith(MEDIA_PREFIX)) return src;
  const path = src.slice(MEDIA_PREFIX.length);
  return isMediaPath(path) ? `${base}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}` : src;
}

/** Every photo path a post's stored JSON mentions (content, preview and share images). */
export function mediaPathsIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\/media\/([0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120})/g)) {
    found.add(match[1]!);
  }
  return [...found];
}

/**
 * Whether an avatar address is a file in Quire's own public storage (where Settings uploads
 * them), optionally in this person's folder. Anything else would load from a host the writer
 * picked on every page their avatar appears on, telling that host who looked.
 */
export function isStoredAvatar(url: string, owner?: string): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  const prefix = `${base}/storage/v1/object/public/${PUBLIC_BUCKET}/`;
  if (!url.startsWith(prefix)) return false;
  const path = url.slice(prefix.length);
  return isMediaPath(path) && (!owner || path.startsWith(`${owner}/`));
}
