import 'server-only';

import { getBlockedIds } from '@features/moderation/queries';
import { toProfile } from '@features/profiles/to-profile';
import type { Comment } from '@features/posts/types';
import type { Profile } from '@features/profiles/types';

import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Comments loaded per post; the section says so when a post has more. */
export const MAX_COMMENTS = 1000;

/**
 * Each comment's mentions, settled by account when it was written: the handle as written to
 * the account's current handle, or null once the account is deleted. An account the viewer
 * can't see (one still on its sign-up handle) is left out, so the text stays plain.
 */
async function mentionsByComment(
  supabase: ServerSupabase,
  commentIds: number[],
): Promise<Map<number, Comment['mentions']>> {
  const { data } = await supabase
    .from('comment_mentions')
    .select('comment_id, handle, profile_id, profiles(handle)')
    .in('comment_id', commentIds);
  const byComment = new Map<number, Record<string, string | null>>();
  for (const row of data ?? []) {
    const current = row.profile_id === null ? null : row.profiles?.handle;
    if (current === undefined) continue;
    const mentions = byComment.get(row.comment_id) ?? {};
    mentions[row.handle.toLowerCase()] = current;
    byComment.set(row.comment_id, mentions);
  }
  return byComment;
}

/** Stands in for the author of a comment whose account was deleted. */
const DELETED_ACCOUNT: Profile = {
  id: 'deleted',
  handle: 'deleted',
  displayName: 'Deleted account',
  bio: '',
  avatarUrl: null,
};

export async function getComments(
  supabase: ServerSupabase,
  postId: string,
  viewerId: string | null,
): Promise<Comment[]> {
  const { data: rows } = await supabase
    .from('comments')
    .select('id, parent_id, body, created_at, updated_at, deleted_at, author_id, moderation')
    .eq('post_id', postId)
    .order('created_at')
    .limit(MAX_COMMENTS);
  if (!rows || rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const authorIds = [...new Set(rows.flatMap((row) => (row.author_id ? [row.author_id] : [])))];
  const [
    { data: authors },
    { data: counts },
    { data: mine },
    blocked,
    { data: suspended },
    mentions,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, handle, display_name, bio, avatar_url')
      .in('id', authorIds),
    supabase.from('comment_like_counts').select('comment_id, likes').in('comment_id', ids),
    viewerId
      ? supabase
          .from('comment_likes')
          .select('comment_id')
          .eq('user_id', viewerId)
          .in('comment_id', ids)
      : Promise.resolve({ data: [] as Array<{ comment_id: number }> }),
    getBlockedIds(supabase, viewerId),
    authorIds.length
      ? supabase.rpc('suspended_among', { p_users: authorIds })
      : Promise.resolve({ data: [] as string[] }),
    mentionsByComment(supabase, ids),
  ]);
  const suspendedIds = new Set(suspended ?? []);
  const authorById = new Map((authors ?? []).map((row) => [row.id, toProfile(row)]));
  const likesById = new Map((counts ?? []).map((row) => [row.comment_id!, row.likes ?? 0]));
  const likedByViewer = new Set((mine ?? []).map((row) => row.comment_id));

  return rows.flatMap((row) => {
    // A deleted account leaves only blanked comments that others replied to.
    const author = row.author_id
      ? authorById.get(row.author_id)
      : row.deleted_at
        ? DELETED_ACCOUNT
        : undefined;
    if (!author) return [];
    // Someone the viewer blocked: their place in the thread stays, their words don't.
    const moderation = row.moderation as Comment['moderation'];
    const authorSuspended = suspendedIds.has(author.id);
    const hidden =
      row.deleted_at !== null ||
      moderation !== 'visible' ||
      authorSuspended ||
      blocked.has(author.id);
    return [
      {
        id: row.id,
        parentId: row.parent_id,
        body: hidden ? '' : row.body,
        deleted: row.deleted_at !== null,
        blockedAuthor: blocked.has(author.id),
        moderation,
        authorSuspended,
        mentions: hidden ? {} : (mentions.get(row.id) ?? {}),
        createdAt: row.created_at,
        // A small grace period so saving right after posting doesn't count as an edit.
        edited: !row.deleted_at && Date.parse(row.updated_at) - Date.parse(row.created_at) > 5_000,
        likeCount: likesById.get(row.id) ?? 0,
        likedByViewer: likedByViewer.has(row.id),
        author,
      },
    ];
  });
}
