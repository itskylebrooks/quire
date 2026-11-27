import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@shared/lib/supabase/database.types';
import { PRIVATE_BUCKET, PUBLIC_BUCKET, mediaUrl } from '@shared/lib/media-path';
import { absoluteUrl } from '@shared/lib/site-url';

type Db = SupabaseClient<Database>;
type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

const PAGE = 1000;

/** Every row of a query, a page at a time (the API returns at most 1000 rows per request). */
async function all<T>(page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error('Export query failed');
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

async function handlesOf(db: Db, ids: string[]): Promise<Map<string, string>> {
  const handles = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db
      .from('profiles')
      .select('id, handle')
      .in('id', ids.slice(i, i + 200));
    for (const row of data ?? []) handles.set(row.id, row.handle);
  }
  return handles;
}

/** Storage keeps one flat folder per user: images/<user id>/<file>. */
/** A user's uploaded files in one bucket: public `images`, or `post-images` (Friends posts). */
export async function listImagePaths(
  db: Db,
  userId: string,
  bucket: typeof PUBLIC_BUCKET | typeof PRIVATE_BUCKET = PUBLIC_BUCKET,
): Promise<Array<{ path: string; size: number | null; createdAt: string | null }>> {
  const files: Array<{ path: string; size: number | null; createdAt: string | null }> = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(userId, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error('Listing images failed');
    for (const file of data ?? []) {
      if (!file.id) continue; // A folder, not a file.
      files.push({
        path: `${userId}/${file.name}`,
        size: (file.metadata as { size?: number } | null)?.size ?? null,
        createdAt: file.created_at ?? null,
      });
    }
    if (!data || data.length < PAGE) return files;
  }
}

/**
 * Everything the person put into Quire, as one JSON document: their profile and settings, posts
 * (drafts and unpublished edits included), sections, comments, reactions, recommendations (`reposts`), saved
 * posts, likes, follows, blocks, reports, direct messages and uploaded images. Other people's
 * content is referred to, never copied (a conversation is the two people's, so both sides of
 * it are here).
 */
export async function buildExport(db: Db, userId: string) {
  const [
    profile,
    posts,
    drafts,
    sections,
    comments,
    reactions,
    likes,
    following,
    followers,
    blocks,
    friends,
    reports,
    images,
    privateImages,
    conversations,
    topicFollows,
    reposts,
    saved,
    postTopics,
    devices,
    { data: emailSettings },
  ] = await Promise.all([
    db
      .from('profiles')
      .select(
        'id, handle, display_name, bio, links, avatar_url, show_sections, notify_new_posts, searchable, created_at',
      )
      .eq('id', userId)
      .single()
      .then(({ data }) => data),
    all((from, to) =>
      db
        .from('posts')
        .select(
          'id, slug, format, audience, status, title, content, excerpt, scheduled_at, published_at, preview_image_url, preview_description, social_image_url, social_title, social_description, comments_enabled, reactions_enabled, pinned, pin_color, view_count, created_at, updated_at',
        )
        .eq('author_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('post_drafts')
        .select('post_id, title, content, updated_at')
        .eq('author_id', userId)
        .order('post_id')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('sections')
        .select('id, slug, title, audience, position')
        .eq('owner_id', userId)
        .order('position')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('comments')
        .select('id, post_id, parent_id, body, created_at, updated_at, deleted_at, moderation')
        .eq('author_id', userId)
        .order('id')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('reactions')
        .select('post_id, emoji, created_at')
        .eq('user_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('comment_likes')
        .select('comment_id')
        .eq('user_id', userId)
        .order('comment_id')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('follows')
        .select('followee_id, created_at')
        .eq('follower_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('follows')
        .select('follower_id, created_at')
        .eq('followee_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('blocks')
        .select('blocked_id, created_at')
        .eq('blocker_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('friends')
        .select('friend_id, created_at')
        .eq('owner_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('reports')
        .select('target_type, target_id, reason, details, status, created_at')
        .eq('reporter_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    listImagePaths(db, userId),
    listImagePaths(db, userId, PRIVATE_BUCKET),
    all((from, to) =>
      db
        .from('conversations')
        .select('id, user_a, user_b, created_at')
        .or(`user_a.eq.${userId},user_b.eq.${userId}`)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('topic_follows')
        .select('topic, created_at')
        .eq('user_id', userId)
        .order('topic')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('reposts')
        .select('post_id, comment, created_at')
        .eq('user_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('saved_posts')
        .select('post_id, created_at')
        .eq('user_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    all((from, to) =>
      db
        .from('post_topics')
        .select('post_id, topic, posts!inner(author_id)')
        .eq('posts.author_id', userId)
        .order('post_id')
        .range(from, to),
    ),
    // Which devices get notifications (never their keys).
    all((from, to) =>
      db
        .from('push_subscriptions')
        .select('user_agent, created_at, last_used_at')
        .eq('user_id', userId)
        .order('created_at')
        .range(from, to),
    ),
    db
      .from('account_settings')
      .select(
        'locale, email_new_posts, email_activity, email_mentions, digest_following, digest_trending, mentions_from',
      )
      .eq('user_id', userId)
      .maybeSingle(),
  ]);
  if (!profile) throw new Error('No profile');

  const sectionIds = sections.map((section) => section.id);
  const postSections = sectionIds.length
    ? await all((from, to) =>
        db
          .from('post_sections')
          .select('post_id, section_id')
          .in('section_id', sectionIds)
          .order('post_id')
          .range(from, to),
      )
    : [];
  const handles = await handlesOf(db, [
    ...new Set([
      ...following.map((row) => row.followee_id),
      ...followers.map((row) => row.follower_id),
      ...blocks.map((row) => row.blocked_id),
      ...conversations.map((row) => (row.user_a === userId ? row.user_b : row.user_a)),
    ]),
  ]);
  const messages = conversations.length
    ? await all((from, to) =>
        db
          .from('messages')
          .select('id, conversation_id, sender_id, body, moderation, created_at, reply_to')
          .in(
            'conversation_id',
            conversations.map((row) => row.id),
          )
          .order('id')
          .range(from, to),
      )
    : [];
  const messagesByConversation = new Map<string, typeof messages>();
  for (const row of messages) {
    messagesByConversation.set(row.conversation_id, [
      ...(messagesByConversation.get(row.conversation_id) ?? []),
      row,
    ]);
  }
  const pendingById = new Map(drafts.map((draft) => [draft.post_id, draft]));
  // Moderated comments are blank in the table; their text is in the moderation log.
  const moderatedIds = comments
    .filter((comment) => comment.moderation !== 'visible' && !comment.deleted_at)
    .map((comment) => String(comment.id));
  const savedText = new Map<string, string>();
  if (moderatedIds.length) {
    const { data: saved } = await db
      .from('moderation_actions')
      .select('target_id, snapshot, created_at')
      .eq('target_type', 'comment')
      .in('target_id', moderatedIds.slice(0, 1000))
      .order('created_at', { ascending: false });
    for (const row of saved ?? []) {
      const body = (row.snapshot as { body?: unknown } | null)?.body;
      if (!savedText.has(row.target_id) && typeof body === 'string')
        savedText.set(row.target_id, body);
    }
  }
  const topicsByPost = new Map<string, string[]>();
  for (const row of postTopics) {
    topicsByPost.set(row.post_id, [...(topicsByPost.get(row.post_id) ?? []), row.topic]);
  }
  const sectionsByPost = new Map<string, string[]>();
  for (const row of postSections) {
    sectionsByPost.set(row.post_id, [...(sectionsByPost.get(row.post_id) ?? []), row.section_id]);
  }
  const people = <T>(rows: T[], id: (row: T) => string, at: (row: T) => string) =>
    rows.flatMap((row) => {
      const handle = handles.get(id(row));
      return handle ? [{ handle, since: at(row) }] : [];
    });

  return {
    format: 'quire-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    sections,
    posts: posts.map((post) => {
      const pending = pendingById.get(post.id);
      return {
        ...post,
        sectionIds: sectionsByPost.get(post.id) ?? [],
        topics: topicsByPost.get(post.id) ?? [],
        // Edits to a live post that were saved but not yet published.
        pendingEdits: pending
          ? { title: pending.title, content: pending.content, updatedAt: pending.updated_at }
          : null,
      };
    }),
    comments: comments.map(({ deleted_at, body, moderation, ...comment }) => ({
      ...comment,
      body: deleted_at
        ? null
        : moderation === 'visible'
          ? body
          : (savedText.get(String(comment.id)) ?? null),
      deletedAt: deleted_at,
      moderation,
    })),
    reactions,
    reposts,
    savedPosts: saved,
    followedTopics: topicFollows.map((row) => row.topic),
    notificationDevices: devices,
    settings: emailSettings
      ? {
          language: emailSettings.locale,
          emailNewPosts: emailSettings.email_new_posts,
          emailReplies: emailSettings.email_activity,
          emailMentions: emailSettings.email_mentions,
          mentionsFrom: emailSettings.mentions_from,
          weeklyDigest: {
            following: emailSettings.digest_following,
            trending: emailSettings.digest_trending,
          },
        }
      : null,
    likedCommentIds: likes.map((row) => row.comment_id),
    following: people(
      following,
      (row) => row.followee_id,
      (row) => row.created_at,
    ),
    followers: people(
      followers,
      (row) => row.follower_id,
      (row) => row.created_at,
    ),
    blocked: people(
      blocks,
      (row) => row.blocked_id,
      (row) => row.created_at,
    ),
    friends: people(
      friends,
      (row) => row.friend_id,
      (row) => row.created_at,
    ),
    reports,
    conversations: conversations.map((row) => ({
      with: handles.get(row.user_a === userId ? row.user_b : row.user_a) ?? null,
      since: row.created_at,
      messages: (messagesByConversation.get(row.id) ?? []).map((message) => ({
        id: message.id,
        from: message.sender_id === userId ? 'you' : 'them',
        // Removed by moderators: the text is out of the conversation.
        body: message.moderation === 'visible' ? message.body : null,
        at: message.created_at,
        // The message this one answers, by its id in this list.
        replyTo: message.reply_to,
      })),
    })),
    images: [
      ...images.map((image) => ({
        ...image,
        url: db.storage.from(PUBLIC_BUCKET).getPublicUrl(image.path).data.publicUrl,
      })),
      // Photos of Friends posts: their Quire address, which opens for their owner.
      ...privateImages.map((image) => ({ ...image, url: absoluteUrl(mediaUrl(image.path)) })),
    ],
  };
}
