import 'server-only';

import { redirect } from 'next/navigation';

import type { ServerSupabase } from '@shared/lib/supabase/server';

/** The current handle of the blog that used `handle` before, while nobody else has taken it. */
export async function renamedTo(supabase: ServerSupabase, handle: string): Promise<string | null> {
  if (!/^[a-z0-9_-]{3,32}$/i.test(handle)) return null;
  const { data } = await supabase
    .from('handle_history')
    .select('profiles(handle)')
    .eq('handle', handle)
    .maybeSingle();
  return data?.profiles?.handle ?? null;
}

/**
 * Before a page gives up on an unknown handle: if it is a blog's old handle, send the reader to
 * the same page under the new one. Temporary redirects, since the old handle can be taken later.
 */
export async function redirectIfRenamed(
  supabase: ServerSupabase,
  handle: string,
  pathFor: (handle: string) => string,
): Promise<void> {
  const current = await renamedTo(supabase, handle);
  if (current && current.toLowerCase() !== handle.toLowerCase()) redirect(pathFor(current));
}
