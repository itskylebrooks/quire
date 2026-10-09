import 'server-only';

import { getBlockedIds } from '@features/moderation/queries';
import { toProfile } from '@features/profiles/to-profile';
import type { Comment } from '@features/posts/types';
import type { Profile } from '@features/profiles/types';

import { mentionedHandles } from './comment-text';
import type { ServerSupabase } from '@shared/lib/supabase/server';

/** Comments loaded per post; the section says so when a post has more. */
export const MAX_COMMENTS = 1000;

async function existingHandles(supabase: ServerSupabase, handles: string[]): Promise<Set<string>> {
  const unique = [...new Set(handles)].slice(0, 200);
  if (unique.length === 0) return new Set();
  const { data } = await supabase.from('profiles').select('handle').in('handle', unique);
  return new Set((data ?? []).map((row) => row.handle.toLowerCase()));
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
  const [{ data: authors }, { data: counts }, { data: mine }, blocked, { data: suspended }] =
    await Promise.all([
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
    ]);
  const suspendedIds = new Set(suspended ?? []);
  const authorById = new Map((authors ?? []).map((row) => [row.id, toProfile(row)]));
  const known = await existingHandles(
    supabase,
    rows.flatMap((row) => (row.deleted_at ? [] : mentionedHandles(row.body))),
  );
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
        mentions: hidden ? [] : mentionedHandles(row.body).filter((handle) => known.has(handle)),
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
