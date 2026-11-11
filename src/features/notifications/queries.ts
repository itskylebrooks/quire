import 'server-only';

import { toProfile } from '@features/profiles/to-profile';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import {
  type AppNotification,
  HIDDEN_KINDS,
  type NotificationTab,
  QUIET_KINDS,
  isKnownKind,
} from './types';

const SNIPPET_LENGTH = 140;

const snippet = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > SNIPPET_LENGTH ? `${flat.slice(0, SNIPPET_LENGTH).trimEnd()}…` : flat;
};

function textOf(
  data: unknown,
  key: 'reason' | 'rule' | 'target' | 'check' | 'site',
): string | null {
  const value = (data as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * The signed-in user's newest inbox entries, grouped in the database (see notification_groups).
 * Row-level security limits rows to their own.
 */
export async function getNotifications(
  supabase: ServerSupabase,
  tab: NotificationTab = 'all',
  limit = 30,
  /** Same-day entries are grouped by the reader's day. */
  timeZone = 'UTC',
): Promise<AppNotification[]> {
  const { data: groups } = await supabase.rpc('notification_groups', {
    p_tab: tab,
    p_limit: limit,
    p_time_zone: timeZone,
  });
  if (!groups?.length) return [];
  const secondIds = [...new Set(groups.flatMap((group) => group.actor_ids.slice(1)))];
  const [{ data }, { data: seconds }] = await Promise.all([
    supabase
      .from('notifications')
      .select(
        `id, kind, created_at, read_at, comment_id, emoji, data,
         actor:profiles!notifications_actor_id_fkey(id, handle, display_name, bio, avatar_url),
         post:posts(slug, title, author:profiles!posts_author_id_fkey(handle)),
         comment:comments(body, moderation)`,
      )
      .in(
        'id',
        groups.map((group) => group.latest_id),
      ),
    secondIds.length
      ? supabase
          .from('profiles')
          .select('id, handle, display_name, bio, avatar_url')
          .in('id', secondIds)
      : Promise.resolve({ data: [] }),
  ]);

  const rowById = new Map((data ?? []).map((row) => [row.id, row]));
  const secondById = new Map((seconds ?? []).map((row) => [row.id, toProfile(row)]));
  const actorIds = [...new Set((data ?? []).flatMap((row) => (row.actor ? [row.actor.id] : [])))];
  const { data: suspended } = actorIds.length
    ? await supabase.rpc('suspended_among', { p_users: actorIds })
    : { data: [] as string[] };
  const silenced = new Set(suspended ?? []);

  return groups.flatMap((group) => {
    const row = rowById.get(group.latest_id);
    if (!row || !isKnownKind(row.kind) || !row.actor) return [];
    // Someone other than the person the entry leads with.
    const secondId = group.actor_ids.find((actor) => actor !== row.actor!.id);
    return [
      {
        id: row.id,
        kind: row.kind,
        createdAt: row.created_at,
        unread: group.unread,
        actor: toProfile(row.actor),
        second: (secondId && secondById.get(secondId)) || null,
        actorCount: group.actor_count,
        emojis: group.emojis,
        post: row.post
          ? { slug: row.post.slug, title: row.post.title, authorHandle: row.post.author.handle }
          : null,
        commentId: row.comment_id,
        commentSnippet:
          row.comment && row.comment.moderation === 'visible' && !silenced.has(row.actor.id)
            ? snippet(row.comment.body)
            : null,
        emoji: row.emoji,
        reason: textOf(row.data, 'reason'),
        rule: textOf(row.data, 'rule'),
        target: textOf(row.data, 'target'),
        heldSite: textOf(row.data, 'check') ? (textOf(row.data, 'site') ?? '') : null,
        invited: (row.data as { invited?: unknown } | null)?.invited === true,
      },
    ];
  });
}

/** The bell's number: things to answer or know about. Likes are left out. */
export async function getUnreadCount(supabase: ServerSupabase): Promise<number> {
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null)
    .not('kind', 'in', `(${[...QUIET_KINDS, ...HIDDEN_KINDS].join(',')})`);
  return count ?? 0;
}
