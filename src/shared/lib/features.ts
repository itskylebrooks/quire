/**
 * What parts of Quire are switched on: the one place to say so. A feature that's off is hidden,
 * not removed: no link or menu leads to it, its pages answer 404, the sitemap leaves it out, and
 * its code and tests stay, so switching it back on brings it back as it was.
 *
 * Each can be set per deployment with an environment variable, FEATURE_<NAME>=on or off (also
 * true/false, 1/0), read on the server at request time. The reasons and when each comes back:
 * docs/decisions.md.
 */
export const FEATURE_DEFAULTS = {
  /** The Topics feed tab, topic pages, the topic picker when writing, topic labels on posts. */
  topics: true,
  /** The Trending feed tab (and its section in the weekly digest). Hidden until posts arrive daily. */
  trending: false,
  /** The Explore page: search, every topic, people to follow. */
  explore: true,
  /** The Stats page. Writers still see each post's views on it. */
  stats: true,
} as const;

export type Feature = keyof typeof FEATURE_DEFAULTS;
export type Features = Record<Feature, boolean>;
export const FEATURE_NAMES = Object.keys(FEATURE_DEFAULTS) as Feature[];

const ON = new Set(['on', 'true', '1', 'yes']);
const OFF = new Set(['off', 'false', '0', 'no']);

/** The defaults above, with any FEATURE_<NAME> variable laid over them. */
export function envFeatures(env: Record<string, string | undefined> = process.env): Features {
  const features = { ...FEATURE_DEFAULTS } as Features;
  for (const name of FEATURE_NAMES) {
    const value = env[`FEATURE_${name.toUpperCase()}`]?.trim().toLowerCase();
    if (value && ON.has(value)) features[name] = true;
    else if (value && OFF.has(value)) features[name] = false;
  }
  return features;
}

/** For tests only (see features-server.ts): the cookie that switches features for one browser. */
export const FEATURE_COOKIE = 'quire-features';

/** `topics,explore` turns those on; `!stats` turns one off; anything else is ignored. */
export function applyFeatureCookie(base: Features, value: string | undefined): Features {
  const features = { ...base };
  for (const item of (value ?? '').split(',')) {
    const off = item.trim().startsWith('!');
    const name = item.trim().replace(/^!/, '') as Feature;
    if (FEATURE_NAMES.includes(name)) features[name] = !off;
  }
  return features;
}
