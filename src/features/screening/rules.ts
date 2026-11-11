import { SHORTENERS, isUnder, siteOf } from './links';

/** What the automatic check can find (the names the database and the moderation queue use). */
export const CHECKS = [
  'unsafe_site',
  'blocked_site',
  'short_link',
  'new_account_link',
  'repeated_link',
] as const;
export type Check = (typeof CHECKS)[number];

export type Finding = { check: Check; url: string };

/** An account this young is new: short links anywhere, and any link in a comment, wait. */
export const NEW_ACCOUNT_MS = 2 * 86_400_000;

/** A comment linking to a site its writer already linked in this many comments today waits. */
export const REPEATS_PER_DAY = 3;

export type Screening = {
  target: 'post' | 'comment' | 'profile';
  links: readonly string[];
  /** How long the writer has had their account. */
  accountAgeMs: number;
  /** Domains moderators block (each covers its subdomains). */
  blockedSites: readonly string[];
  /** Links Google Web Risk lists as phishing, malware or unwanted software. */
  unsafe: ReadonlySet<string>;
  /** For comments: how many of the writer's other comments today link to each site. */
  earlierToday?: ReadonlyMap<string, number>;
};

/**
 * What's wrong with a post's, comment's or profile's links, if anything: every finding, so the
 * moderator sees them all. Rules only, no guessing at what the words mean.
 */
export function findProblems(input: Screening): Finding[] {
  const findings: Finding[] = [];
  const isNew = input.accountAgeMs < NEW_ACCOUNT_MS;
  for (const url of input.links) {
    const site = siteOf(url);
    if (!site) continue;
    if (input.unsafe.has(url)) findings.push({ check: 'unsafe_site', url });
    if (input.blockedSites.some((domain) => isUnder(site, domain))) {
      findings.push({ check: 'blocked_site', url });
    }
    if (isNew && SHORTENERS.some((domain) => isUnder(site, domain))) {
      findings.push({ check: 'short_link', url });
    }
    if (input.target === 'comment' && isNew) findings.push({ check: 'new_account_link', url });
    if (input.target === 'comment' && (input.earlierToday?.get(site) ?? 0) >= REPEATS_PER_DAY) {
      findings.push({ check: 'repeated_link', url });
    }
  }
  return findings;
}
