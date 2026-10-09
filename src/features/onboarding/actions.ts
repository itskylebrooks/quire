'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fail, failHandle, failIssue } from '@i18n/fail';

import { HandleSchema, type HandleStatus } from '@features/profiles/handle';
import { TOPIC_SLUG } from '@features/topics/types';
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
  displayName: z.string().trim().max(80, 'nameTooLong'),
  topics: z.array(z.string().regex(TOPIC_SLUG)).max(30).default([]),
});

/** The first-sign-in step: set a handle (and optionally a name), then carry on. */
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
      ...(parsed.data.displayName ? { display_name: parsed.data.displayName } : {}),
    })
    .eq('id', userId);
  if (error) return failHandle(error, 'saveTryAgain');
  // Topics seed the For you feed; failing to save them shouldn't block getting started.
  if (parsed.data.topics.length > 0) {
    await supabase.from('topic_follows').upsert(
      parsed.data.topics.map((topic) => ({ user_id: userId, topic })),
      { onConflict: 'user_id,topic', ignoreDuplicates: true },
    );
  }
  redirect(safeNextPath(next));
}
