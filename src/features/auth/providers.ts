import 'server-only';

import { getSupabaseConfig } from '@shared/lib/supabase/config';

export type AuthProvider = 'google' | 'apple';

const KNOWN: AuthProvider[] = ['google', 'apple'];

/**
 * The social sign-ins switched on in Supabase Auth, so the page only offers ones that work.
 * Asked at most every five minutes; on any failure, just email codes.
 */
export async function getAuthProviders(): Promise<AuthProvider[]> {
  const config = getSupabaseConfig();
  if (!config) return [];
  try {
    const response = await fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.anonKey },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return [];
    const settings = (await response.json()) as { external?: Record<string, unknown> };
    return KNOWN.filter((provider) => settings.external?.[provider] === true);
  } catch {
    return [];
  }
}
