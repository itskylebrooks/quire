import 'server-only';

import type { JSONContent } from '@tiptap/core';

import { getTopicsForPosts } from '@features/topics/queries';
import { toPrefixTsQuery } from '@features/search/query';
import {
  decodeFeedCursor,
  decodeKeyset,
  decodeOffset,
  encodeFeedCursor,
  encodeKeyset,
  encodeOffset,
} from '@shared/lib/cursor';
import type { Tables } from '@shared/lib/supabase/database.types';
import { type ServerSupabase, getViewerId } from '@shared/lib/supabase/server';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { toProfile } from '@features/profiles/to-profile';
import { plainText, splitPost } from '@features/editor/photo-doc';
import { privatePhotoPaths, signPrivatePhotos, signedAddress } from '@features/media/signed';
import { photosFromDoc } from '@features/photos/photos';
import { summarizeReactions } from '@features/reactions/summary';
import { publicPhotoUrl } from '@shared/lib/media-path';
import type { Profile } from '@features/profiles/types';

import { isLive } from './live';
import { readingMinutes } from './reading-time';

import type {
  Blog,
  EditablePost,
  FeedTab,
  OwnerList,
  Post,
  PostFormat,
  PostPhotos,
  PostSummary,
  PublishSettings,
  Section,
} from './types';

const PROFILE_COLUMNS = 'id, handle, display_name, bio, avatar_url, official';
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
  row: Tables<'posts'>,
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

/** The topics ranking goes this deep; past it there is nothing more to ask for. */
const TOPICS_DEPTH = 1000;

type FeedPick = {
  post_id: string;
  reason: string;
  reason_topic: string | null;
  reason_user: string | null;
  reason_kind: string | null;
};

/** Ranked picks as cards, each saying why it was picked. */
async function toPicks(supabase: ServerSupabase, picks: FeedPick[]): Promise<PostSummary[]> {
  if (picks.length === 0) return [];
  const userIds = [...new Set(picks.flatMap((pick) => pick.reason_user ?? []))];
  const [{ data: rows }, { data: users }, { data: topics }] = await Promise.all([
    supabase
      .from('listed_posts')
      .select(SUMMARY_COLUMNS)
      .in(
        'id',
        picks.map((pick) => pick.post_id),
      )
      .returns<SummaryRow[]>(),
    userIds.length
      ? supabase.from('profiles').select(PROFILE_COLUMNS).in('id', userIds)
      : Promise.resolve({ data: [] }),
    supabase.from('topics').select('slug, name'),
  ]);
  const posts = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  const userById = new Map((users ?? []).map((row) => [row.id, toProfile(row)]));
  const topicName = new Map((topics ?? []).map((row) => [row.slug, row.name]));
  return picks.flatMap((pick) => {
    const post = posts.get(pick.post_id);
    if (!post) return [];
    const user = pick.reason_user ? userById.get(pick.reason_user) : undefined;
    const because: PostSummary['because'] =
      pick.reason === 'friends' && user
        ? {
            kind: 'friends',
            user,
            did:
              pick.reason_kind === 'commented' || pick.reason_kind === 'reposted'
                ? pick.reason_kind
                : 'reacted',
          }
        : pick.reason === 'topic' && pick.reason_topic
          ? {
              kind: 'topic',
              topic: {
                slug: pick.reason_topic,
                name: topicName.get(pick.reason_topic) ?? pick.reason_topic,
              },
            }
          : pick.reason === 'popular'
            ? { kind: 'popular' }
            : undefined;
    return [{ ...post, feedKey: `fy:${post.id}`, because }];
  });
}

type FeedEntry = {
  feed_key: string;
  post_id: string;
  recommender_ids: string[];
  recommender_count: number;
  note: string | null;
  note_by: string | null;
};

/** Following-feed entries as cards: each post once, with who recommends it when anyone does. */
async function toFeedItems(supabase: ServerSupabase, entries: FeedEntry[]): Promise<PostSummary[]> {
  if (entries.length === 0) return [];
  const postIds = [...new Set(entries.map((entry) => entry.post_id))];
  const peopleIds = [
    ...new Set(
      entries.flatMap((entry) => [
        ...entry.recommender_ids,
        ...(entry.note_by ? [entry.note_by] : []),
      ]),
    ),
  ];
  const [{ data: rows }, { data: people }] = await Promise.all([
    // Friends posts the viewer may see belong in Following (row-level security decides).
    supabase
      .from('visible_posts')
      .select(SUMMARY_COLUMNS)
      .in('id', postIds)
      .returns<SummaryRow[]>(),
    peopleIds.length
      ? supabase.from('profiles').select(PROFILE_COLUMNS).in('id', peopleIds)
      : Promise.resolve({ data: [] }),
  ]);
  const posts = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  const personById = new Map((people ?? []).map((row) => [row.id, toProfile(row)]));
  return entries.flatMap((entry) => {
    const post = posts.get(entry.post_id);
    if (!post) return [];
    const by = entry.recommender_ids.flatMap((id) => personById.get(id) ?? []);
    const noteBy = entry.note_by ? personById.get(entry.note_by) : undefined;
    return [
      {
        ...post,
        feedKey: entry.feed_key,
        recommended:
          entry.recommender_count > 0 && by.length > 0
            ? {
                by,
                count: entry.recommender_count,
                note: entry.note && noteBy ? { by: noteBy, text: entry.note } : null,
              }
            : undefined,
      },
    ];
  });
}

export type Page<T> = { items: T[]; nextCursor: string | null };

export const PAGE_SIZE = 20;

/** Trim a fetched page of PAGE_SIZE + 1 rows and say whether more follow. */
export function pageOf<T>(rows: T[]): { items: T[]; more: boolean } {
  return { items: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}

const keysetAfter = (row: { live_at: string | null; id: string | null } | undefined) =>
  row?.live_at && row.id ? encodeKeyset({ at: row.live_at, id: row.id }) : null;

/**
 * A page of the home feed. Trending is ranked in the database over the last 30 days and pages
 * by position; Following pages by date. A malformed cursor gives an empty page.
 */
export async function getFeedPage(
  supabase: ServerSupabase,
  tab: FeedTab,
  viewerId: string | null,
  cursor: string | null = null,
): Promise<Page<PostSummary>> {
  if (tab === 'topics') {
    // Posts from every topic the reader follows, each card naming the topic it came from.
    if (!viewerId) return { items: [], nextCursor: null };
    const offset = cursor === null ? 0 : decodeOffset(cursor);
    if (offset === null) return { items: [], nextCursor: null };
    const { data } = await supabase.rpc('topics_feed', {
      p_offset: offset,
      p_limit: PAGE_SIZE + 1,
    });
    const { items: rows, more } = pageOf(data ?? []);
    const picks: FeedPick[] = rows.map((row) => ({
      post_id: row.post_id,
      reason: 'topic',
      reason_topic: row.topic,
      reason_user: null,
      reason_kind: null,
    }));
    return {
      items: await toPicks(supabase, picks),
      nextCursor:
        more && offset + PAGE_SIZE <= TOPICS_DEPTH ? encodeOffset(offset + PAGE_SIZE) : null,
    };
  }

  if (tab === 'trending') {
    const offset = cursor === null ? 0 : decodeOffset(cursor);
    if (offset === null) return { items: [], nextCursor: null };
    const { data } = await supabase
      .from('trending_posts')
      .select(SUMMARY_COLUMNS)
      .order('score', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE_SIZE)
      .returns<SummaryRow[]>();
    const { items, more } = pageOf(data ?? []);
    if (offset === 0 && items.length === 0) {
      // A quiet month: show the newest posts instead of an empty front page.
      const { data: latest } = await supabase
        .from('listed_posts')
        .select(SUMMARY_COLUMNS)
        .order('live_at', { ascending: false })
        .limit(PAGE_SIZE)
        .returns<SummaryRow[]>();
      return { items: await toSummaries(supabase, latest ?? []), nextCursor: null };
    }
    return {
      items: await toSummaries(supabase, items),
      nextCursor: more ? encodeOffset(offset + PAGE_SIZE) : null,
    };
  }

  if (!viewerId) return { items: [], nextCursor: null };
  const after = cursor === null ? null : decodeFeedCursor(cursor);
  if (cursor !== null && !after) return { items: [], nextCursor: null };
  const { data } = await supabase.rpc('following_feed', {
    p_before_at: after?.at,
    p_before_key: after?.key,
    p_limit: PAGE_SIZE + 1,
  });
  const { items: entries, more } = pageOf(data ?? []);
  const last = entries.at(-1);
  return {
    items: await toFeedItems(supabase, entries),
    nextCursor: more && last ? encodeFeedCursor({ at: last.feed_at, key: last.feed_key }) : null,
  };
}

export async function getProfileByHandle(supabase: ServerSupabase, handle: string) {
  const { data } = await supabase
    .from('profiles')
    .select(`${PROFILE_COLUMNS}, links, show_sections, notify_new_posts, searchable, show_follows`)
    .eq('handle', handle)
    .maybeSingle();
  return data;
}

export async function getBlog(supabase: ServerSupabase, handle: string): Promise<Blog | null> {
  const row = await getProfileByHandle(supabase, handle);
  // An account still on its temporary handle has no blog yet.
  if (!row || isPlaceholderHandle(row.handle)) return null;
  const [stats, sections] = await Promise.all([
    supabase.from('profile_stats').select('followers, following, posts').eq('id', row.id).single(),
    supabase
      .from('sections')
      .select('id, slug, title, audience')
      .eq('owner_id', row.id)
      .order('position')
      .returns<Section[]>(),
  ]);
  return {
    profile: toProfile(row),
    settings: {
      links: row.links,
      showSections: row.show_sections,
      notifyNewPosts: row.notify_new_posts,
      searchable: row.searchable,
      showFollows: row.show_follows,
    },
    stats: {
      followers: Number(stats.data?.followers ?? 0),
      following: Number(stats.data?.following ?? 0),
      posts: Number(stats.data?.posts ?? 0),
    },
    sections: sections.data ?? [],
  };
}

/**
 * How many posts the section menu lists under each choice, counted as the page lists them: every
 * live post the viewer may see (Friends ones for friends), so a number always matches the list it
 * opens. Two queries: all of them, and the ones in any section with their sections.
 */
export async function getSectionCounts(
  supabase: ServerSupabase,
  authorId: string,
): Promise<{ all: number; bySection: Map<string, number> }> {
  const [all, linked] = await Promise.all([
    supabase
      .from('visible_posts')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', authorId),
    supabase
      .from('visible_posts')
      .select('post_sections!inner(section_id)')
      .eq('author_id', authorId)
      .returns<Array<{ post_sections: Array<{ section_id: string }> }>>(),
  ]);
  const bySection = new Map<string, number>();
  for (const post of linked.data ?? []) {
    for (const { section_id } of post.post_sections) {
      bySection.set(section_id, (bySection.get(section_id) ?? 0) + 1);
    }
  }
  return { all: all.count ?? 0, bySection };
}

/**
 * A page of one blog: newest first, optionally within a section or matching a search. On the
 * first page of the plain blog view the pinned posts (up to three, newest first) lead, and are
 * left out of later pages.
 */
export async function getBlogPage(
  supabase: ServerSupabase,
  authorId: string,
  options: { sectionId?: string | null; search?: string | null; cursor?: string | null } = {},
): Promise<Page<PostSummary>> {
  const cursor = options.cursor ?? null;
  const after = cursor === null ? null : decodeKeyset(cursor);
  if (cursor !== null && !after) return { items: [], nextCursor: null };
  const query = options.search ? toPrefixTsQuery(options.search) : null;
  if (options.search && !query) return { items: [], nextCursor: null };
  const plainView = !options.sectionId && !query;

  const [{ data }, pinned] = await Promise.all([
    supabase.rpc('blog_posts', {
      p_author_id: authorId,
      p_section_id: options.sectionId ?? undefined,
      p_query: query ?? undefined,
      p_exclude_pinned: plainView,
      p_before_at: after?.at,
      p_before_id: after?.id,
      p_limit: PAGE_SIZE + 1,
    }),
    plainView && !after
      ? supabase
          .from('listed_posts')
          .select(SUMMARY_COLUMNS)
          .eq('author_id', authorId)
          .eq('pinned', true)
          .order('published_at', { ascending: false })
          .limit(3)
          .returns<SummaryRow[]>()
      : Promise.resolve({ data: [] as SummaryRow[] }),
  ]);
  const { items, more } = pageOf(data ?? []);
  return {
    items: await toSummaries(supabase, [...(pinned.data ?? []), ...(items as SummaryRow[])]),
    nextCursor: more ? keysetAfter(items.at(-1)) : null,
  };
}

/**
 * Up to three other posts from the same blog for the end of an article: ones sharing a section
 * first, then the newest.
 */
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

export type SuggestionReason = 'mutual' | 'topic' | 'popular';

export type Suggestion = { profile: Profile; followers: number; reason: SuggestionReason };

export async function getSuggestedProfiles(
  supabase: ServerSupabase,
  limit: number,
  viewerId: string | null,
): Promise<Suggestion[]> {
  // Ranked in the database: people your follows follow, blogs in your topics, then popular
  // ones; never yourself, people you follow, blocked either way, or suspended accounts.
  const { data: picks } = await supabase.rpc('suggested_blogs', { p_limit: limit });
  const ids = (picks ?? []).map((pick) => pick.profile_id).filter((id) => id !== viewerId);
  if (ids.length === 0) return [];
  const [{ data: profiles }, { data: stats }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).in('id', ids),
    supabase.from('profile_stats').select('id, followers').in('id', ids),
  ]);
  const byId = new Map((profiles ?? []).map((row) => [row.id, toProfile(row)]));
  const followers = new Map((stats ?? []).map((row) => [row.id, Number(row.followers ?? 0)]));
  const reasons = new Map((picks ?? []).map((pick) => [pick.profile_id, pick.reason]));
  return ids.flatMap((id) => {
    const profile = byId.get(id);
    return profile
      ? [
          {
            profile,
            followers: followers.get(id) ?? 0,
            reason: reasons.get(id) as SuggestionReason,
          },
        ]
      : [];
  });
}

export async function isFollowing(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileId: string,
): Promise<boolean> {
  if (!viewerId || viewerId === profileId) return false;
  const { count } = await supabase
    .from('follows')
    .select('*', { count: 'exact', head: true })
    .eq('follower_id', viewerId)
    .eq('followee_id', profileId);
  return (count ?? 0) > 0;
}

/** Which of these profiles the viewer follows. */
export async function getFollowedIds(
  supabase: ServerSupabase,
  viewerId: string | null,
  profileIds: string[],
): Promise<Set<string>> {
  if (!viewerId || profileIds.length === 0) return new Set();
  const { data } = await supabase
    .from('follows')
    .select('followee_id')
    .eq('follower_id', viewerId)
    .in('followee_id', profileIds);
  return new Set((data ?? []).map((row) => row.followee_id));
}
