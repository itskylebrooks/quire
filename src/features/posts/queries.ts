import 'server-only';

import type { JSONContent } from '@tiptap/core';

import { plainText, splitPost } from '@features/editor/photo-doc';
import { privatePhotoPaths, signPrivatePhotos, signedAddress } from '@features/media/signed';
import { photosFromDoc } from '@features/photos/photos';
import { getProfileByHandle } from '@features/profiles/queries';
import { PROFILE_COLUMNS, toProfile } from '@features/profiles/to-profile';
import { summarizeReactions } from '@features/reactions/summary';
import { getTopicsForPosts } from '@features/topics/queries';
import { publicPhotoUrl } from '@shared/lib/media-path';
import type { Tables } from '@shared/lib/supabase/database.types';
import { type ServerSupabase, getViewerId } from '@shared/lib/supabase/server';

import { isLive } from './live';
import { readingMinutes } from './reading-time';

import type {
  EditablePost,
  OwnerList,
  Post,
  PostFormat,
  PostPhotos,
  PostSummary,
  PublishSettings,
} from './types';

/**
 * Posts as the database holds them, turned into what pages show: a card (`PostSummary`), a whole
 * post for reading, a post for its writer's editor, and the writer's own lists. The lists other
 * features page through build on `toSummaries`: the home feeds (features/feed/queries.ts), a
 * blog (features/blog/queries.ts), search, topics, Read later and recommendations.
 */

export const SUMMARY_COLUMNS = `id, slug, title, excerpt, preview_image_url, preview_description, status,
  pinned, pin_color, published_at, scheduled_at, view_count, author_id, word_count, edited_at`;

export type SummaryRow = Pick<
  Tables<'posts'>,
  | 'id'
  | 'slug'
  | 'title'
  | 'excerpt'
  | 'preview_image_url'
  | 'preview_description'
  | 'status'
  | 'pinned'
  | 'pin_color'
  | 'published_at'
  | 'scheduled_at'
  | 'view_count'
  | 'author_id'
  | 'word_count'
  | 'edited_at'
>;

const toSettings = (
  // Only the columns it reads: a `*` select doesn't return the computed fields that the posts
  // Row type carries, and supabase-js 2.120 stopped typing them on such rows.
  row: Pick<
    Tables<'posts'>,
    | 'status'
    | 'audience'
    | 'scheduled_at'
    | 'slug'
    | 'preview_image_url'
    | 'preview_description'
    | 'social_image_url'
    | 'social_title'
    | 'social_description'
    | 'pinned'
    | 'pin_color'
    | 'comments_enabled'
    | 'reactions_enabled'
  >,
  sectionIds: string[],
  topics: string[],
): PublishSettings => ({
  // A draft opening the publish panel is about to go out now.
  status: row.status === 'scheduled' ? 'scheduled' : 'published',
  audience: row.audience === 'friends' ? 'friends' : 'public',
  scheduledAt: row.scheduled_at,
  slug: row.slug,
  previewImageUrl: row.preview_image_url,
  previewDescription: row.preview_description,
  socialImageUrl: row.social_image_url,
  socialTitle: row.social_title,
  socialDescription: row.social_description,
  sectionIds,
  topics,
  pinned: row.pinned,
  pinColor: row.pin_color,
  commentsEnabled: row.comments_enabled,
  reactionsEnabled: row.reactions_enabled,
});

/** A photo post's photos and description, ready for its carousel; null for text posts. */
function photosOf(
  media: { format: string; audience: string; content: unknown } | undefined,
  signed: Map<string, string>,
): PostPhotos | null {
  if (media?.format !== 'photo' || !media.content || typeof media.content !== 'object') return null;
  return photosFromDoc(media.content as JSONContent, {
    address: media.audience === 'public' ? publicPhotoUrl : signedAddress(signed),
  });
}

/**
 * Links straight to storage for the photos (and covers) of these Friends posts, one request for
 * the lot: the reader was allowed to see each post, so its writer's own photos are theirs to load.
 */
async function signFriendsPhotos(
  rows: SummaryRow[],
  media: Array<{ id: string; format: string; audience: string; content: unknown }>,
): Promise<Map<string, string>> {
  const authorOf = new Map(rows.map((row) => [row.id, row.author_id]));
  const coverOf = new Map(rows.map((row) => [row.id, row.preview_image_url]));
  const paths = media.flatMap((item) => {
    const author = authorOf.get(item.id);
    if (item.audience !== 'friends' || !author) return [];
    const cover = coverOf.get(item.id);
    const photos =
      item.format === 'photo' && item.content && typeof item.content === 'object'
        ? splitPost(item.content as JSONContent).photos
        : [];
    return privatePhotoPaths([...photos, ...(cover ? [{ src: cover, variants: [] }] : [])], author);
  });
  return paths.length > 0 ? signPrivatePhotos(paths) : new Map();
}

/** A short text post's text, whole; the database sends content only for those (and photos). */
function fullTextOf(media: { format: string; content: unknown } | undefined): string | null {
  if (media?.format !== 'text' || !media.content || typeof media.content !== 'object') return null;
  return plainText(media.content as JSONContent) || null;
}

/** A card's reactions by emoji (post_media counts them); null where they're off. */
function reactionsOf(
  media: { reactions_enabled: boolean; reactions: unknown } | undefined,
): PostSummary['reactions'] {
  if (!media?.reactions_enabled) return null;
  const rows = Array.isArray(media.reactions) ? media.reactions : [];
  const counts: Array<{ emoji: string; count: number }> = [];
  const mine = new Set<string>();
  for (const row of rows as Array<Record<string, unknown>>) {
    if (typeof row?.emoji !== 'string' || typeof row.count !== 'number') continue;
    counts.push({ emoji: row.emoji, count: row.count });
    if (row.mine === true) mine.add(row.emoji);
  }
  return summarizeReactions(counts, mine);
}

/** Attach authors, comment/reaction counts and photos to post rows. */
export async function toSummaries(
  supabase: ServerSupabase,
  rows: SummaryRow[],
): Promise<PostSummary[]> {
  if (rows.length === 0) return [];
  // Views are the author's alone: everyone else's cards never carry them.
  const viewerId = await getViewerId().catch(() => null);
  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  const [{ data: authors }, { data: counts }, topics, { data: media }, { data: saved }] =
    await Promise.all([
      supabase.from('profiles').select(PROFILE_COLUMNS).in('id', authorIds),
      supabase
        .from('post_counts')
        .select('post_id, comments, reactions')
        .in(
          'post_id',
          rows.map((row) => row.id),
        ),
      getTopicsForPosts(
        supabase,
        rows.map((row) => row.id),
      ),
      supabase.rpc('post_media', { p_ids: rows.map((row) => row.id) }),
      // Which of these the reader has put aside, for the Read later mark on each card.
      viewerId
        ? supabase
            .from('saved_posts')
            .select('post_id')
            .eq('user_id', viewerId)
            .in(
              'post_id',
              rows.map((row) => row.id),
            )
        : Promise.resolve({ data: [] as Array<{ post_id: string }> }),
    ]);
  const savedIds = new Set((saved ?? []).map((row) => row.post_id));
  const signed = await signFriendsPhotos(rows, media ?? []);
  const mediaById = new Map((media ?? []).map((row) => [row.id, row]));
  const authorById = new Map((authors ?? []).map((row) => [row.id, toProfile(row)]));
  const countsById = new Map((counts ?? []).map((row) => [row.post_id, row]));

  return rows.flatMap((row) => {
    const author = authorById.get(row.author_id);
    if (!author) return [];
    const count = countsById.get(row.id);
    return [
      {
        id: row.id,
        slug: row.slug,
        title: row.title,
        excerpt: row.preview_description || row.excerpt,
        // A cover straight from storage, like the photos: public from its CDN, a Friends post's by
        // a link of its own. Its /media address would cost every card a server request.
        coverUrl: !row.preview_image_url
          ? null
          : mediaById.get(row.id)?.audience === 'public'
            ? publicPhotoUrl(row.preview_image_url)
            : signedAddress(signed)(row.preview_image_url),
        format: mediaById.get(row.id)?.format === 'photo' ? 'photo' : 'text',
        audience: mediaById.get(row.id)?.audience === 'friends' ? 'friends' : 'public',
        photos: photosOf(mediaById.get(row.id), signed),
        fullText: fullTextOf(mediaById.get(row.id)),
        status: row.status as PostSummary['status'],
        pinned: row.pinned,
        pinColor: row.pin_color,
        liveAt: row.published_at ?? row.scheduled_at,
        viewCount: row.author_id === viewerId ? row.view_count : null,
        readingMinutes: readingMinutes(row.word_count),
        wordCount: row.word_count,
        editedAt: row.edited_at,
        commentCount: Number(count?.comments ?? 0),
        reactionCount: Number(count?.reactions ?? 0),
        reactions: reactionsOf(mediaById.get(row.id)),
        saved: row.author_id === viewerId ? null : savedIds.has(row.id),
        topics: topics.get(row.id) ?? [],
        author,
      },
    ];
  });
}

/** "Read next": posts sharing this one's topics, and the author's other posts (ranked in SQL). */
export async function getRelatedPosts(
  supabase: ServerSupabase,
  post: { id: string },
): Promise<PostSummary[]> {
  const { data: picks } = await supabase.rpc('related_posts', { p_post: post.id, p_limit: 3 });
  const ids = (picks ?? []).map((pick) => pick.post_id);
  if (ids.length === 0) return [];
  const { data: rows } = await supabase
    .from('listed_posts')
    .select(SUMMARY_COLUMNS)
    .in('id', ids)
    .returns<SummaryRow[]>();
  const byId = new Map((await toSummaries(supabase, rows ?? [])).map((item) => [item.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** The owner's unlisted posts: drafts, hidden, and scheduled ones not yet live. */
export async function getOwnerPosts(
  supabase: ServerSupabase,
  authorId: string,
  list: OwnerList,
): Promise<PostSummary[]> {
  let query = supabase
    .from('posts')
    .select(SUMMARY_COLUMNS)
    .eq('author_id', authorId)
    .order('updated_at', { ascending: false });
  if (list === 'drafts') query = query.eq('status', 'draft').eq('is_blank', false);
  if (list === 'moderated') query = query.neq('moderation', 'visible');
  if (list === 'scheduled') {
    query = query.eq('status', 'scheduled').gt('scheduled_at', new Date().toISOString());
  }
  const { data } = await query.returns<SummaryRow[]>();
  return toSummaries(supabase, data ?? []);
}

export type LatestDraft = {
  id: string;
  title: string;
  format: PostFormat;
};

/** The author's most recently touched drafts (not untouched blanks), for "Continue writing". */
export async function getLatestDrafts(
  supabase: ServerSupabase,
  authorId: string,
  limit = 3,
): Promise<LatestDraft[]> {
  const { data } = await supabase
    .from('posts')
    .select('id, title, format')
    .eq('author_id', authorId)
    .eq('status', 'draft')
    .eq('is_blank', false)
    .order('updated_at', { ascending: false })
    .limit(limit);
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    format: row.format as PostFormat,
  }));
}

/** The author's own published posts, for their view of their blog while it's hidden from others. */
export async function getOwnPublishedPosts(
  supabase: ServerSupabase,
  authorId: string,
): Promise<PostSummary[]> {
  const { data } = await supabase
    .from('posts')
    .select(SUMMARY_COLUMNS)
    .eq('author_id', authorId)
    .in('status', ['published', 'scheduled'])
    .lte('published_at', new Date().toISOString())
    .order('published_at', { ascending: false })
    .limit(100)
    .returns<SummaryRow[]>();
  return toSummaries(supabase, data ?? []);
}

/**
 * A post by its link: published, hidden (link only) or scheduled and due, or any of the
 * viewer's own non-draft posts. Hidden posts never come through table reads, only this lookup.
 */
export async function getReadablePost(
  supabase: ServerSupabase,
  handle: string,
  slug: string,
): Promise<Post | null> {
  const author = await getProfileByHandle(supabase, handle);
  if (!author) return null;
  const { data: row } = await supabase
    .rpc('get_post_by_slug', { p_author_id: author.id, p_slug: slug })
    .select('*, post_sections(section_id), post_topics(topic)')
    .maybeSingle();
  if (!row || row.status === 'draft') return null;
  const [summary] = await toSummaries(supabase, [row]);
  if (!summary) return null;
  const sectionIds = row.post_sections.map((link) => link.section_id);
  return {
    ...summary,
    content: row.content as JSONContent,
    authorSearchable: author.searchable,
    ...(row.moderation === 'pending' || row.moderation === 'removed'
      ? {
          moderation: {
            state: row.moderation,
            reason: row.moderation_reason,
            rule: row.moderation_rule,
          },
        }
      : {}),
    settings: toSettings(
      row,
      sectionIds,
      row.post_topics.map((link) => link.topic),
    ),
  };
}

/** A post for its author's editor, with any pending edits applied. */
export async function getEditablePost(
  supabase: ServerSupabase,
  id: string,
  viewerId: string,
): Promise<EditablePost | null> {
  const [{ data: row }, { data: author }] = await Promise.all([
    supabase
      .from('posts')
      .select(
        '*, post_sections(section_id), post_topics(topic), post_drafts(title, content, updated_at)',
      )
      .eq('id', id)
      .eq('author_id', viewerId)
      .maybeSingle(),
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', viewerId).single(),
  ]);
  if (!row || !author) return null;
  const pending = isLive(row) ? row.post_drafts : null;
  return {
    id: row.id,
    format: row.format === 'photo' ? 'photo' : 'text',
    audience: row.audience === 'friends' ? 'friends' : 'public',
    status: row.status as EditablePost['status'],
    title: pending?.title ?? row.title,
    content: (pending?.content ?? row.content) as JSONContent,
    hasPendingEdits: pending !== null,
    version: editVersion(isLive(row), row.updated_at, pending?.updated_at ?? null),
    settings: toSettings(
      row,
      row.post_sections.map((link) => link.section_id),
      row.post_topics.map((link) => link.topic),
    ),
    author: toProfile(author),
  };
}

/**
 * Identifies the stored state autosave last saw: the post's updated_at when edited in place,
 * the pending edits' updated_at for live posts ("none" before the first pending edit). A save
 * that does not match was made against stale content and is refused.
 */
export function editVersion(live: boolean, postUpdatedAt: string, pendingUpdatedAt: string | null) {
  return live ? (pendingUpdatedAt ?? 'none') : postUpdatedAt;
}
