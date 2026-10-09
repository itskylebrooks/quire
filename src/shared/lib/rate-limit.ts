import 'server-only';

import { headers } from 'next/headers';

/**
 * A small in-memory limiter for public endpoints that cost something (search, subscribing by
 * email). It counts per address per window on this server instance. With several instances each
 * counts on its own, so the hosting firewall should carry the real limit (docs/launch.md); this
 * one stops a single misbehaving client from flooding one instance.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
let sweptAt = Date.now();

function sweep(now: number) {
  if (now - sweptAt < 60_000) return;
  sweptAt = now;
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
}

/** The caller's address, as the hosting proxy reports it. */
export async function clientAddress(): Promise<string> {
  let h: Awaited<ReturnType<typeof headers>>;
  try {
    h = await headers();
  } catch {
    return 'unknown';
  }
  return (
    h.get('x-real-ip') ??
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('cf-connecting-ip') ??
    'unknown'
  );
}

/** True when this address may do `name` again: at most `limit` times per `windowMs`. */
export async function allow(name: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  sweep(now);
  const key = `${name}:${await clientAddress()}`;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}
