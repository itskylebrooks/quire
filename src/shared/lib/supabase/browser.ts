import { createBrowserClient } from '@supabase/ssr';

import { getSupabaseConfig } from './config';
import type { Database } from './database.types';
import { fetchWithUploadTimeout } from './upload-timeout';

/** The browser's Supabase client. Uploads to storage give up after a while (upload-timeout.ts). */
export function createSupabaseBrowserClient() {
  const config = getSupabaseConfig();
  return config
    ? createBrowserClient<Database>(config.url, config.anonKey, {
        global: { fetch: fetchWithUploadTimeout },
      })
    : null;
}
