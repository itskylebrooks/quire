'use server';

import { z } from 'zod';

import { fail, failDb } from '@i18n/fail';
import { pushSoon } from '@features/push/soon';
import type { ActionResult } from '@shared/lib/action-result';
import { clientWithViewer } from '@shared/lib/supabase/server';

import { reportError } from '@shared/lib/report-error';

import { MESSAGE_COLUMNS, PLAIN_COLUMNS, getMessages, toMessage } from './queries';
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
  /** The message this one answers, in the same conversation. */
  replyTo: number | null = null,
): Promise<
  ActionResult<{
    /** Null when it was sent but couldn't be read back: the thread then looks for it. */
    message: Message | null;
    conversationId: string | null;
  }>
> {
  const args = z
    .object({
      toId: Uuid,
      body: z.string().trim().min(1, 'writeSomething').max(MESSAGE_MAX, 'tooLong'),
      replyTo: MessageId.nullable(),
    })
    .safeParse({ toId, body, replyTo });
  if (!args.success)
    return await fail(args.error.issues[0]?.message === 'tooLong' ? 'tooLong' : 'writeSomething');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { data: id, error } = await supabase.rpc('send_message', {
    p_to: args.data.toId,
    p_body: args.data.body,
    p_reply_to: args.data.replyTo ?? undefined,
  });
  if (error) {
    if (error.hint === 'not_friends') return await fail('notFriends');
    return await failDb(error, 'messageFailed');
  }
  // It's sent: from here on nothing reports a failure, or a second try would send it twice. The
  // recipient's push (one per conversation while it stays unread) goes out now.
  pushSoon();
  const full = await supabase
    .from('messages')
    .select(`${MESSAGE_COLUMNS}, conversation_id` as const)
    .eq('id', id)
    .maybeSingle();
  if (full.data) {
    return { ok: true, conversationId: full.data.conversation_id, message: toMessage(full.data) };
  }
  reportError('message-read-back', full.error ?? 'no row', { quotes: true });
  const plain = await supabase
    .from('messages')
    .select(`${PLAIN_COLUMNS}, conversation_id` as const)
    .eq('id', id)
    .maybeSingle();
  if (plain.data) {
    return { ok: true, conversationId: plain.data.conversation_id, message: toMessage(plain.data) };
  }
  reportError('message-read-back', plain.error ?? 'no row', { quotes: false });
  return { ok: true, conversationId: null, message: null };
}

/** New messages since one (the thread's poll), or the ones before one (scrolling up). */
export async function loadThreadMessages(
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
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  try {
    return {
      ok: true,
      ...(await getMessages(supabase, args.data.conversationId, args.data.cursor)),
    };
  } catch {
    return await fail('tryAgain');
  }
}

/** Everything in the conversation has been seen: the dot goes. */
export async function markConversationRead(conversationId: string): Promise<void> {
  if (!Uuid.safeParse(conversationId).success) return;
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return;
  await supabase.rpc('mark_conversation_read', { p_conversation: conversationId });
}
