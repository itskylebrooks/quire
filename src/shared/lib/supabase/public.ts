import 'server-only';

import { createClient } from '@supabase/supabase-js';

import { getSupabaseConfig } from './config';
import type { Database } from './database.types';

/**
 * A signed-out client without cookies, for public documents (RSS, sitemap) that are the same
 * for everyone and can be cached. Row-level security limits it to what anyone may read.
 */
export function createSupabasePublicClient() {
  const config = getSupabaseConfig();
  if (!config) throw new Error('Supabase is not configured. See "Getting started" in README.md.');
  return createClient<Database>(config.url, config.anonKey, { auth: { persistSession: false } });
}
