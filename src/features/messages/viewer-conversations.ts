import 'server-only';
import { cache } from 'react';

import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { getConversations } from './queries';

/**
 * The viewer's conversations, asked for once per request: the Messages layout lists them, and
 * its index page only needs to know whether there are any.
 */
export const viewerConversations = cache(async (viewerId: string) =>
  getConversations(await createSupabaseServerClient(), viewerId),
);
