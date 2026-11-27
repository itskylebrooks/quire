'use server';

import { z } from 'zod';
import { fail, failDb } from '@i18n/fail';

import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { pushSoon } from '@features/push/soon';

import { isAllowedReaction } from './emoji-list';

const Emoji = z
  .string()
  .min(1)
  .max(16)
  // Whole value must be emoji: pictographs with joiners, variation selectors and skin tones.
  .regex(
    /^\p{Extended_Pictographic}(?:\p{Extended_Pictographic}|\u200d|\ufe0f|\p{Emoji_Modifier})*$/u,
  );

/**
 * Add the emoji, or remove it if the viewer already used it. Only the offered reactions can be
 * added; one from before the set was chosen can still be removed.
 */
export async function toggleReaction(
  postId: string,
  emoji: string,
): Promise<ActionResult<{ added: boolean }>> {
  if (!Emoji.safeParse(emoji).success) return await fail('notReaction');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');

  const { count } = await supabase
    .from('reactions')
    .delete({ count: 'exact' })
    .eq('post_id', postId)
    .eq('user_id', userId)
    .eq('emoji', emoji);
  if (count && count > 0) return { ok: true, added: false };
  if (!isAllowedReaction(emoji)) return await fail('notReaction');

  const { error } = await supabase
    .from('reactions')
    .insert({ post_id: postId, user_id: userId, emoji });
  if (error) return await failDb(error, 'cannotReact');
  pushSoon();
  return { ok: true, added: true };
}
