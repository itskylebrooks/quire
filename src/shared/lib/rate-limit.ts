import 'server-only';

import { headers } from 'next/headers';

/**
 * A small in-memory limiter for public endpoints that cost something (search). It counts per
 * address per window on this server instance. With several instances each counts on its own, so
 * the hosting firewall should carry the real limit (docs/deploying.md); this one stops a single
 * misbehaving client from flooding one instance.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
let sweptAt = Date.now();

/** Memory stays bounded under a flood from many addresses: past this, the counts start over. */
const MAX_BUCKETS = 50_000;

function sweep(now: number) {
  if (now - sweptAt < 60_000 && buckets.size < MAX_BUCKETS) return;
  sweptAt = now;
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  if (buckets.size >= MAX_BUCKETS) buckets.clear();
}

/**
 * The caller's address, as the hosting proxy reports it (Vercel sets x-real-ip itself, so a
 * client can't choose it), or null where nothing reports one: a developer's machine, the test
 * runs, a host without the headers. Also what signed-out readers' views are keyed by
 * (viewer-key.ts).
 */
export async function clientAddress(): Promise<string | null> {
  let h: Awaited<ReturnType<typeof headers>>;
  try {
    h = await headers();
  } catch {
    return null;
  }
  return (
    h.get('x-real-ip') ??
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('cf-connecting-ip') ??
    null
  );
}

/**
 * True when this address may do `name` again: at most `limit` times per `windowMs`. Without an
 * address there is nobody to count against: everyone would share one count, and readers would
 * be stopped along with a script, so nothing is (the host's firewall is the real limit).
 */
export async function withinRateLimit(
  name: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  const address = await clientAddress();
  return address === null || withinRateLimitFor(`${name}:${address}`, limit, windowMs);
}

/** The count itself: whether `key` may go again, at most `limit` times per `windowMs`. */
export function withinRateLimitFor(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  sweep(now);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
