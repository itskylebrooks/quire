'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fail, failHandle, failIssue } from '@i18n/fail';

import { HandleSchema, type HandleStatus } from '@features/profiles/handle';
import { MIN_START_TOPICS, TOPIC_SLUG } from '@features/topics/types';
import type { ActionResult } from '@shared/lib/action-result';
import { safeNextPath } from '@shared/lib/safe-next';
import { signedInClient } from '@shared/lib/supabase/server';

/** Live feedback while choosing a handle. */
export async function checkHandle(input: string): Promise<HandleStatus> {
  const parsed = HandleSchema.safeParse(input);
  if (!parsed.success) return 'invalid';
  const { supabase, userId } = await signedInClient();
  if (!userId) return 'invalid';
  const { data } = await supabase.rpc('handle_status', { p_handle: parsed.data });
  return (data as HandleStatus | null) ?? 'invalid';
}

const Choice = z.object({
  handle: HandleSchema,
  displayName: z.string().trim().min(1, 'nameRequired').max(80, 'nameTooLong'),
  topics: z.array(z.string().regex(TOPIC_SLUG)).min(MIN_START_TOPICS, 'pickTopics').max(30),
  searchable: z.boolean(),
  ageConfirmed: z.boolean().refine((yes) => yes, 'ageNeeded'),
});

/**
 * The first-sign-in step, all of it required: a handle, a name, a few topics, whether search
 * engines may list the blog, and that the person is at least 16. Then on to where they were going.
 */
export async function chooseHandle(
  input: z.input<typeof Choice>,
  next: string,
): Promise<ActionResult> {
  const parsed = Choice.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  const { error } = await supabase
    .from('profiles')
    // An empty name leaves any existing one alone.
    .update({
      handle: parsed.data.handle,
      display_name: parsed.data.displayName,
      searchable: parsed.data.searchable,
      // The database stamps the time (guard_age_confirmed); any date sent is replaced.
      age_confirmed_at: new Date().toISOString(),
    })
    .eq('id', userId);
  if (error) return failHandle(error, 'saveTryAgain');
  // Topics fill the Topics feed; failing to save them shouldn't block getting started.
  await supabase.from('topic_follows').upsert(
    parsed.data.topics.map((topic) => ({ user_id: userId, topic })),
    { onConflict: 'user_id,topic', ignoreDuplicates: true },
  );
  redirect(safeNextPath(next));
}
