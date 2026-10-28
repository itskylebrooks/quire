'use server';

import { z } from 'zod';

import { fail, failDb } from '@i18n/fail';
import { pushSoon } from '@features/push/soon';
import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';

import { getMessages } from './queries';
import { MESSAGE_MAX, type Message } from './types';

const Uuid = z.string().uuid();
const MessageId = z.number().int().positive();

/**
 * A message to a friend. The database does the checking (friends both ways, no block, not
 * suspended, not too many an hour) and starts the conversation if it's the first.
 */
export async function sendMessage(
  toId: string,
  body: string,
): Promise<ActionResult<{ message: Message; conversationId: string }>> {
  const args = z
    .object({
      toId: Uuid,
      body: z.string().trim().min(1, 'writeSomething').max(MESSAGE_MAX, 'tooLong'),
    })
    .safeParse({ toId, body });
  if (!args.success)
    return await fail(args.error.issues[0]?.message === 'tooLong' ? 'tooLong' : 'writeSomething');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  const { data: id, error } = await supabase.rpc('send_message', {
    p_to: args.data.toId,
    p_body: args.data.body,
  });
  if (error) {
    if (error.hint === 'not_friends') return await fail('notFriends');
    return await failDb(error, 'messageFailed');
  }
  const { data: row } = await supabase
    .from('messages')
    .select('id, sender_id, body, moderation, created_at, conversation_id')
    .eq('id', id)
    .maybeSingle();
  if (!row) return await fail('messageFailed');
  // The recipient's push (one per conversation while it stays unread) goes out now.
  pushSoon();
  return {
    ok: true,
    conversationId: row.conversation_id,
    message: {
      id: row.id,
      senderId: row.sender_id,
      body: row.body,
      removed: false,
      createdAt: row.created_at,
    },
  };
}

/** New messages since one (the thread's poll), or the ones before one (scrolling up). */
export async function loadMessages(
  conversationId: string,
  cursor: { after: number } | { before: number },
): Promise<ActionResult<{ messages: Message[]; more: boolean }>> {
  const args = z
    .object({
      conversationId: Uuid,
      cursor: z.union([z.object({ after: MessageId }), z.object({ before: MessageId })]),
    })
    .safeParse({ conversationId, cursor });
  if (!args.success) return await fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  return { ok: true, ...(await getMessages(supabase, args.data.conversationId, args.data.cursor)) };
}

/** Everything in the conversation has been seen: the dot goes. */
export async function markConversationRead(conversationId: string): Promise<void> {
  if (!Uuid.safeParse(conversationId).success) return;
  const { supabase, userId } = await signedInClient();
  if (!userId) return;
  await supabase.rpc('mark_conversation_read', { p_conversation: conversationId });
}
