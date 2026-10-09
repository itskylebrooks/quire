'use server';

import { createSupabaseServerClient } from '@shared/lib/supabase/server';

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' });
}
