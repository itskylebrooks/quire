import { createBrowserClient } from '@supabase/ssr';

import { SECURE_COOKIES } from '../cookies';
import { getSupabaseConfig } from './config';
import type { Database } from './database.types';
import { fetchWithUploadTimeout } from './upload-timeout';

/**
 * The browser's Supabase client. It writes the session cookies after signing in (Secure on
 * HTTPS); uploads to storage give up after a while (upload-timeout.ts).
 */
export function createSupabaseBrowserClient() {
  const config = getSupabaseConfig();
  return config
    ? createBrowserClient<Database>(config.url, config.anonKey, {
        cookieOptions: { secure: SECURE_COOKIES },
        global: { fetch: fetchWithUploadTimeout },
      })
    : null;
}
