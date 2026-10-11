import 'server-only';

import { redirect } from 'next/navigation';

import type { ServerSupabase } from '@shared/lib/supabase/server';

const SHAPE = /^[a-z0-9_-]{3,32}$/i;

/** The current handle of the blog that used `handle` before (old handles stay their owner's). */
export async function renamedTo(supabase: ServerSupabase, handle: string): Promise<string | null> {
  if (!SHAPE.test(handle)) return null;
  const { data } = await supabase
    .from('handle_history')
    .select('profiles(handle)')
    .eq('handle', handle)
    .maybeSingle();
  return data?.profiles?.handle ?? null;
}

/**
 * Before a page gives up on an unknown handle: if it is a blog's old handle, send the reader to
 * the same page under the new one. Temporary redirects: the account, and with it the handle's
 * owner, can go.
 */
export async function redirectIfRenamed(
  supabase: ServerSupabase,
  handle: string,
  pathFor: (handle: string) => string,
): Promise<void> {
  const current = await renamedTo(supabase, handle);
  if (current && current.toLowerCase() !== handle.toLowerCase()) redirect(pathFor(current));
}

/**
 * Whether `handle` belonged to an account that no longer exists. Its handles rest for 30 days
 * after the deletion (longer while a suspension lasts), and its pages say so instead of 404.
 */
export async function isRetiredHandle(supabase: ServerSupabase, handle: string): Promise<boolean> {
  if (!SHAPE.test(handle)) return false;
  const { data } = await supabase.rpc('is_retired_handle', { p_handle: handle.toLowerCase() });
  return data === true;
}
