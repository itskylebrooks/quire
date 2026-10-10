/** Where Quire imports from, and which hosts it may contact for each. */

export type ImportSource =
  | { kind: 'telegraph'; path: string; canonical: string }
  | { kind: 'teletype'; url: string; canonical: string };

export const isTelegraphHost = (host: string) => host === 'telegra.ph' || host === 'graph.org';
export const isTeletypeHost = (host: string) =>
  host === 'teletype.in' || /^[a-z0-9-]{1,63}\.teletype\.in$/.test(host);

/** Where Substack and Medium keep the images in their posts. */
const isSubstackImageHost = (host: string) =>
  host === 'substackcdn.com' ||
  host === 'substack-post-media.s3.amazonaws.com' ||
  /^bucketeer-[a-z0-9-]{1,80}\.s3\.amazonaws\.com$/.test(host);
const isMediumImageHost = (host: string) =>
  host === 'cdn-images-1.medium.com' || host === 'miro.medium.com';

/** Images are copied only from the services' own file hosts. */
export const isImportImageHost = (host: string) =>
  isTelegraphHost(host) ||
  isTeletypeHost(host) ||
  isSubstackImageHost(host) ||
  isMediumImageHost(host);

/** Where posts can come from: two by their export file, two by links. */
export const IMPORT_PLATFORMS = ['substack', 'medium', 'telegraph', 'teletype'] as const;
export type ImportPlatform = (typeof IMPORT_PLATFORMS)[number];
export type ExportPlatform = Extract<ImportPlatform, 'substack' | 'medium'>;
export const isExportPlatform = (platform: ImportPlatform): platform is ExportPlatform =>
  platform === 'substack' || platform === 'medium';

/**
 * A Telegraph page (telegra.ph/Title-10-07) or a Teletype article (teletype.in/@blog/post, or
 * blog.teletype.in/post). Anything else, including custom domains, is not imported.
 */
export function classifyImportUrl(input: string): ImportSource | null {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, '');

  if (isTelegraphHost(host)) {
    if (!/^\/[\w%-]{1,256}$/.test(path)) return null;
    return { kind: 'telegraph', path: path.slice(1), canonical: `https://telegra.ph${path}` };
  }
  if (host === 'teletype.in') {
    if (!/^\/@[A-Za-z0-9_]{1,64}\/[A-Za-z0-9_-]{1,200}$/.test(path)) return null;
    const canonical = `https://teletype.in${path}`;
    return { kind: 'teletype', url: canonical, canonical };
  }
  if (isTeletypeHost(host)) {
    if (!/^\/[A-Za-z0-9_-]{1,200}$/.test(path)) return null;
    const canonical = `https://${host}${path}`;
    return { kind: 'teletype', url: canonical, canonical };
  }
  return null;
}
