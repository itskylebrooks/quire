import { NextResponse } from 'next/server';

import { safeNextPath } from '@shared/lib/safe-next';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

/**
 * Where Google or Apple send people back after they agree to sign in. The one-time code is
 * swapped for a session (PKCE: only the browser that started the sign-in holds the verifier),
 * then the reader continues to where they were.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get('next'));
  const code = url.searchParams.get('code');
  const failed = () =>
    NextResponse.redirect(new URL(`/login?error=oauth&next=${encodeURIComponent(next)}`, url));

  // The provider reports cancelations and refusals as ?error=…
  if (!code || url.searchParams.has('error')) return failed();

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return failed();
  // New accounts pick a handle first; everyone else passes straight through.
  return NextResponse.redirect(new URL(`/welcome?next=${encodeURIComponent(next)}`, url));
}
