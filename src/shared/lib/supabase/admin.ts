import 'server-only';

import { type SupabaseClient, createClient } from '@supabase/supabase-js';

import { getSupabaseConfig } from './config';
import type { Database } from './database.types';

let admin: SupabaseClient<Database> | null = null;

/**
 * The service-role client, which bypasses row-level security. Server-only, and used solely for
 * work a signed-in reader must not be able to do themselves, such as counting views, sending
 * email and pushes, moving photos between buckets and checking links. Null when the key is not
 * configured, in which case those features quietly do nothing.
 */
export function getAdminClient(): SupabaseClient<Database> | null {
  const config = getSupabaseConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) return null;
  admin ??= createClient<Database>(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
