import 'server-only';

import { variantUrl } from '@shared/lib/image-variants';
import { MEDIA_PREFIX, PRIVATE_BUCKET, isMediaPath } from '@shared/lib/media-path';
import { getAdminClient } from '@shared/lib/supabase/admin';

/** How long a link to a private photo works. */
const VALID_SECONDS = 2 * 60 * 60;
/**
 * How long the same link is handed out again: the browser has the photo cached under it, so
 * the feed and the post page don't fetch it twice. Every link handed out still works for at
 * least an hour after.
 */
const REUSE_MS = 60 * 60 * 1000;
/** Links kept, newest last; the oldest go first past this. */
const KEPT = 5000;

const links = new Map<string, { url: string; until: number }>();

function keep(path: string, url: string, now: number) {
  links.delete(path);
  links.set(path, { url, until: now + REUSE_MS });
  if (links.size > KEPT) links.delete(links.keys().next().value!);
}

/**
 * Links straight to storage for files in the private bucket, which its CDN serves: a Friends
 * post's photos, without a trip through Quire's server for each one (/media checks access, then
 * redirects). Call it only for files the asker may see: photos of a post they were allowed to
 * read, by that post's own writer (see `privatePhotoPaths`). A file that isn't there (yet, or
 * any more) has no link; its /media address still works.
 */
export async function signPrivatePhotos(
  paths: Iterable<string>,
  {
    fresh = false,
  }: {
    /**
     * Ask storage whether the file is there now rather than reuse a link: a file that moved to
     * the public bucket keeps its old link working for nothing until it's due.
     */
    fresh?: boolean;
  } = {},
): Promise<Map<string, string>> {
  const now = Date.now();
  const found = new Map<string, string>();
  const missing: string[] = [];
  for (const path of new Set(paths)) {
    if (!isMediaPath(path)) continue;
    const kept = fresh ? undefined : links.get(path);
    if (kept && kept.until > now) found.set(path, kept.url);
    else missing.push(path);
  }
  const admin = missing.length > 0 ? getAdminClient() : null;
  if (!admin) return found;
  const { data } = await admin.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrls(missing, VALID_SECONDS);
  for (const row of data ?? []) {
    if (row.error || !row.path || !row.signedUrl) continue;
    found.set(row.path, row.signedUrl);
    keep(row.path, row.signedUrl, now);
  }
  return found;
}

/**
 * Every file of a post's photos worth a link: each photo and its smaller copies, only from the
 * writer's own folder. Another writer's photo pasted into a post isn't theirs to share, and
 * stays on /media, which checks it against its own writer's posts.
 */
export function privatePhotoPaths(
  photos: Array<{ src: string; variants: number[] }>,
  authorId: string,
): string[] {
  return photos.flatMap((photo) => {
    if (!photo.src.startsWith(MEDIA_PREFIX)) return [];
    const path = photo.src.slice(MEDIA_PREFIX.length);
    if (!isMediaPath(path) || !path.startsWith(`${authorId}/`)) return [];
    return [path, ...photo.variants.map((width) => variantUrl(path, width))];
  });
}

/** A photo's address with the links found: straight to storage where there's one, else /media. */
export const signedAddress = (signed: Map<string, string>) => (src: string) =>
  src.startsWith(MEDIA_PREFIX) ? (signed.get(src.slice(MEDIA_PREFIX.length)) ?? src) : src;
