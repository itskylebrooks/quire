import 'server-only';

import { toProfile } from '@features/profiles/to-profile';
import { reportError } from '@shared/lib/report-error';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import { type ConversationSummary, type Message, THREAD_PAGE } from './types';

const PROFILE = 'id, handle, display_name, bio, avatar_url';

/** A message's columns, with the one it answers (same conversation, so the same rights). */
export const MESSAGE_COLUMNS =
  'id, sender_id, body, moderation, created_at, reply:reply_to(id, sender_id, body, moderation)';
/**
 * The same without the quotes: what's read when the full read fails, so a thread still shows
 * its messages (without what they answer) rather than look empty. That happened once, between
 * the code that reads replies going live and the database that has them.
 */
export const PLAIN_COLUMNS = 'id, sender_id, body, moderation, created_at';

type QuotedRow = { id: number; sender_id: string; body: string; moderation: string };

export const toMessage = (row: {
  id: number;
  sender_id: string;
  body: string;
  moderation: string;
  created_at: string;
  /** One row (it's the message this one points at); typed as a list for a table that points at
   * itself. Missing when read without quotes. */
  reply?: QuotedRow | QuotedRow[] | null;
}): Message => {
  const reply = Array.isArray(row.reply) ? (row.reply[0] ?? null) : (row.reply ?? null);
  return {
    id: row.id,
    senderId: row.sender_id,
    body: row.body,
    removed: row.moderation !== 'visible',
    createdAt: row.created_at,
    replyTo: reply
      ? {
          id: reply.id,
          senderId: reply.sender_id,
          body: reply.moderation === 'visible' ? reply.body : '',
          removed: reply.moderation !== 'visible',
        }
      : null,
  };
};

/** The viewer's conversations, newest first. Row-level security keeps them to their own. */
export async function getConversations(
  supabase: ServerSupabase,
  viewerId: string,
): Promise<ConversationSummary[]> {
  const { data: rows } = await supabase.rpc('conversations_page', { p_limit: 100 });
  if (!rows?.length) return [];
  const { data: profiles } = await supabase
    .from('profiles')
    .select(PROFILE)
    .in(
      'id',
      rows.map((row) => row.other_id),
    );
  const byId = new Map((profiles ?? []).map((row) => [row.id, toProfile(row)]));
  return rows.flatMap((row) => {
    const other = byId.get(row.other_id);
    if (!other) return [];
    return [
      {
        id: row.id,
        other,
        lastAt: row.last_at,
        lastBody: row.last_body,
        lastMine: row.last_sender_id === viewerId,
        lastRemoved: row.last_removed,
        unread: row.unread,
      },
    ];
  });
}

/** The conversation between the viewer and this person, if there is one they can see. */
export async function findConversation(
  supabase: ServerSupabase,
  viewerId: string,
  otherId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('conversations')
    .select('id')
    .or(
      `and(user_a.eq.${viewerId},user_b.eq.${otherId}),and(user_a.eq.${otherId},user_b.eq.${viewerId})`,
    )
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * A page of a thread, oldest first: the newest `limit` (the start), those before an id (scrolling
 * up) or those after one (new since the last look). `more` says whether older ones remain.
 */
type MessageRow = Parameters<typeof toMessage>[0];
type Page = { before?: number; after?: number; limit?: number };

/** One read of a page, with the given columns (the full ones, or the plain fallback). */
async function readPage(
  supabase: ServerSupabase,
  conversationId: string,
  columns: typeof MESSAGE_COLUMNS | typeof PLAIN_COLUMNS,
  { before, after, limit = THREAD_PAGE }: Page,
) {
  let query = supabase.from('messages').select(columns).eq('conversation_id', conversationId);
  if (after !== undefined) query = query.gt('id', after);
  if (before !== undefined) query = query.lt('id', before);
  const { data, error } =
    after !== undefined
      ? await query.order('id').limit(limit)
      : await query.order('id', { ascending: false }).limit(limit + 1);
  // Either column list gives a MessageRow (the plain one without `reply`).
  return { rows: data as unknown as MessageRow[] | null, error };
}

/**
 * A page of a thread, oldest first: the newest `limit` (the start), those before an id (scrolling
 * up) or those after one (new since the last look). `more` says whether older ones remain.
 * A failed read never comes back as an empty thread: it's tried again without the quotes, and if
 * that fails too it throws (the page then shows its error, with Try again).
 */
export async function getMessages(
  supabase: ServerSupabase,
  conversationId: string,
  page: Page = {},
): Promise<{ messages: Message[]; more: boolean }> {
  const limit = page.limit ?? THREAD_PAGE;
  let read = await readPage(supabase, conversationId, MESSAGE_COLUMNS, page);
  if (read.error) {
    reportError('messages-read', read.error, { quotes: true });
    read = await readPage(supabase, conversationId, PLAIN_COLUMNS, page);
  }
  if (read.error || !read.rows) {
    reportError('messages-read', read.error ?? 'no rows', { quotes: false });
    throw new Error('The conversation could not be read');
  }
  const rows = read.rows;
  if (page.after !== undefined) return { messages: rows.map(toMessage), more: false };
  return { messages: rows.slice(0, limit).reverse().map(toMessage), more: rows.length > limit };
}

/** How many conversations hold something unread: the dot by Messages. */
export async function getUnreadConversations(supabase: ServerSupabase): Promise<number> {
  const { data } = await supabase.rpc('unread_conversations');
  return data ?? 0;
}
