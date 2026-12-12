import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { cache } from 'react';

import { SECURE_COOKIES } from '../cookies';
import { getSupabaseConfig } from './config';
import type { Database } from './database.types';

export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error('Supabase is not configured. See "Getting started" in README.md.');
  }
  const cookieStore = await cookies();

  return createServerClient<Database>(config.url, config.anonKey, {
    cookieOptions: { secure: SECURE_COOKIES },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, where cookies are read-only; middleware refreshes them.
        }
      },
    },
  });
}

export type ServerSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Who the session belongs to, or null: the token's claims, verified. With an asymmetric signing
 * key on the Supabase project that's a signature check here against the project's public key
 * (fetched once and kept), no round trip to Auth; with the older shared secret it asks Auth, as
 * getUser would. docs/deploying.md §1 says which to set up.
 */
export async function viewerIdOf(supabase: ServerSupabase): Promise<string | null> {
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  return typeof id === 'string' && id ? id : null;
}

/** The signed-in user's id, or null. Cached per request. */
export const getViewerId = cache(async (): Promise<string | null> =>
  viewerIdOf(await createSupabaseServerClient()),
);

/** The Supabase client together with the signed-in user's id (null when signed out). */
export async function clientWithViewer() {
  const supabase = await createSupabaseServerClient();
  return { supabase, userId: await viewerIdOf(supabase) };
}
