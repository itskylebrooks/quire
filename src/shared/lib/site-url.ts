/** The public address of the site, for links that leave it (RSS, sitemap, shared links). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://quire.blog').replace(
  /\/+$/,
  '',
);

export const absoluteUrl = (path: string) =>
  `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
