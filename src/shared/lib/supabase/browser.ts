import { createBrowserClient } from '@supabase/ssr';

import { getSupabaseConfig } from './config';
import type { Database } from './database.types';

export function createSupabaseBrowserClient() {
  const config = getSupabaseConfig();
  return config ? createBrowserClient<Database>(config.url, config.anonKey) : null;
}
