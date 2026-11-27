import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { toProfile } from '@features/profiles/to-profile';
import type { Profile } from '@features/profiles/types';
import { blogPath, postPath } from '@shared/lib/paths';
import type { Database } from '@shared/lib/supabase/database.types';

import { CHECKS, type Check } from '@features/screening/rules';

import type { ReportReason } from './schema';

type Db = SupabaseClient<Database>;
type State = 'visible' | 'pending' | 'removed';

export type QueuePreview =
  | { kind: 'post'; title: string; excerpt: string; href: string; author: Profile; state: State }
  | { kind: 'comment'; body: string; href: string; author: Profile | null; state: State }
  /** A direct message: its words and sender, nothing more of the conversation. */
  | { kind: 'message'; body: string; href: string; author: Profile; state: State }
  | { kind: 'profile'; profile: Profile; href: string; suspended: boolean };

/** What the automatic link check found: which check, and the link (src/features/screening). */
export type QueueFlag = { check: Check; url: string };

export type QueueItem = {
  targetType: 'post' | 'comment' | 'profile' | 'message';
  targetId: string;
  reports: number;
  reasons: ReportReason[];
  details: string[];
  flags: QueueFlag[];
  lastAt: string;
  preview: QueuePreview | null;
};

const isCheck = (value: unknown): value is Check =>
  typeof value === 'string' && (CHECKS as readonly string[]).includes(value);

function flagsOf(value: unknown): QueueFlag[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: { check?: unknown; url?: unknown } | null) =>
    isCheck(entry?.check) && typeof entry.url === 'string'
      ? [{ check: entry.check, url: entry.url }]
      : [],
  );
}

const PROFILE = 'id, handle, display_name, bio, avatar_url';

/**
 * Open reports and the automatic check's flags, grouped by what they're about, with a look at
 * each item. `queue` must be the
 * moderator's own client (the database checks the role); `db` reads the reported content and
 * may be the service role, since moderators need to see what was hidden.
 */
export async function getQueue(queue: Db, db: Db): Promise<QueueItem[]> {
  const { data: rows, error } = await queue.rpc('moderation_queue', { p_limit: 100 });
  if (error || !rows) return [];
  const ids = (type: string) =>
    rows.filter((row) => row.target_type === type).map((row) => row.target_id);

  const postIds = ids('post').filter((id) => /^[0-9a-f-]{36}$/.test(id));
  const commentIds = ids('comment')
    .filter((id) => /^\d{1,18}$/.test(id))
    .map(Number);
  const profileIds = ids('profile').filter((id) => /^[0-9a-f-]{36}$/.test(id));
  const messageIds = ids('message')
    .filter((id) => /^\d{1,18}$/.test(id))
    .map(Number);

  const [
    { data: posts },
    { data: comments },
    { data: profiles },
    { data: suspensions },
    { data: messages },
  ] = await Promise.all([
    postIds.length
      ? db
          .from('posts')
          .select(
            `id, slug, title, excerpt, moderation, author:profiles!posts_author_id_fkey(${PROFILE})`,
          )
          .in('id', postIds)
      : Promise.resolve({ data: [] }),
    commentIds.length
      ? db
          .from('comments')
          .select(
            `id, body, moderation, deleted_at, author:profiles!comments_author_id_fkey(${PROFILE}),
               post:posts(slug, author:profiles!posts_author_id_fkey(handle))`,
          )
          .in('id', commentIds)
      : Promise.resolve({ data: [] }),
    profileIds.length
      ? db.from('profiles').select(PROFILE).in('id', profileIds)
      : Promise.resolve({ data: [] }),
    profileIds.length
      ? db.from('suspensions').select('profile_id, until').in('profile_id', profileIds)
      : Promise.resolve({ data: [] }),
    messageIds.length
      ? db
          .from('messages')
          .select(`id, body, moderation, sender:profiles!messages_sender_id_fkey(${PROFILE})`)
          .in('id', messageIds)
      : Promise.resolve({ data: [] }),
  ]);

  // Removed comments' and messages' text lives in the log; show moderators what was said.
  const saved = async (type: 'comment' | 'message', targetIds: string[]) => {
    const found = new Map<string, string>();
    if (!targetIds.length) return found;
    const { data: snapshots } = await db
      .from('moderation_actions')
      .select('target_id, snapshot, created_at')
      .eq('target_type', type)
      .in('target_id', targetIds)
      .not('snapshot', 'is', null)
      .order('created_at', { ascending: false });
    for (const row of snapshots ?? []) {
      const body = (row.snapshot as { body?: unknown } | null)?.body;
      if (!found.has(row.target_id) && typeof body === 'string') found.set(row.target_id, body);
    }
    return found;
  };
  const [savedBody, savedMessage] = await Promise.all([
    saved(
      'comment',
      (comments ?? []).filter((c) => c.moderation !== 'visible').map((c) => String(c.id)),
    ),
    saved(
      'message',
      (messages ?? []).filter((m) => m.moderation !== 'visible').map((m) => String(m.id)),
    ),
  ]);

  const postById = new Map((posts ?? []).map((post) => [post.id, post]));
  const commentById = new Map((comments ?? []).map((comment) => [String(comment.id), comment]));
  const messageById = new Map((messages ?? []).map((message) => [String(message.id), message]));
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, toProfile(profile)]));
  const suspended = new Set(
    (suspensions ?? [])
      .filter((row) => !row.until || Date.parse(row.until) > Date.now())
      .map((row) => row.profile_id),
  );

  return rows.map((row) => {
    let preview: QueuePreview | null = null;
    if (row.target_type === 'post') {
      const post = postById.get(row.target_id);
      if (post?.author) {
        const author = toProfile(post.author);
        preview = {
          kind: 'post',
          title: post.title,
          excerpt: post.excerpt,
          href: postPath(author.handle, post.slug),
          author,
          state: post.moderation as State,
        };
      }
    } else if (row.target_type === 'comment') {
      const comment = commentById.get(row.target_id);
      if (comment) {
        preview = {
          kind: 'comment',
          body:
            comment.moderation === 'visible' ? comment.body : (savedBody.get(row.target_id) ?? ''),
          href: comment.post
            ? `${postPath(comment.post.author.handle, comment.post.slug)}#c_${comment.id}`
            : '#',
          author: comment.author ? toProfile(comment.author) : null,
          state: comment.moderation as State,
        };
      }
    } else if (row.target_type === 'message') {
      const message = messageById.get(row.target_id);
      if (message?.sender) {
        const author = toProfile(message.sender);
        preview = {
          kind: 'message',
          body:
            message.moderation === 'visible'
              ? message.body
              : (savedMessage.get(row.target_id) ?? ''),
          href: blogPath(author.handle),
          author,
          state: message.moderation as State,
        };
      }
    } else {
      const profile = profileById.get(row.target_id);
      if (profile) {
        preview = {
          kind: 'profile',
          profile,
          href: blogPath(profile.handle),
          suspended: suspended.has(profile.id),
        };
      }
    }
    return {
      targetType: row.target_type as QueueItem['targetType'],
      targetId: row.target_id,
      reports: row.reports,
      reasons: row.reasons as ReportReason[],
      details: row.details ?? [],
      flags: flagsOf(row.flags),
      lastAt: row.last_at,
      preview,
    };
  });
}

export type LogEntry = {
  id: number;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  rule: string;
  createdAt: string;
  moderator: Profile | null;
  /** Kept when the moderator's account is gone. */
  moderatorHandle: string | null;
};

export async function getLog(queue: Db): Promise<LogEntry[]> {
  const { data } = await queue
    .from('moderation_actions')
    .select(
      `id, action, target_type, target_id, reason, rule, created_at, moderator_handle, moderator:profiles!moderation_actions_moderator_id_fkey(${PROFILE})`,
    )
    .order('created_at', { ascending: false })
    .limit(100);
  return (data ?? []).map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    rule: row.rule,
    createdAt: row.created_at,
    moderator: row.moderator ? toProfile(row.moderator) : null,
    moderatorHandle: row.moderator_handle,
  }));
}

export type SuspensionEntry = {
  profile: Profile;
  until: string | null;
  reason: string;
  rule: string;
  since: string;
};

export async function getSuspensions(queue: Db): Promise<SuspensionEntry[]> {
  const { data } = await queue
    .from('suspensions')
    .select(
      `until, reason, rule, created_at, profile:profiles!suspensions_profile_id_fkey(${PROFILE})`,
    )
    .order('created_at', { ascending: false })
    .limit(200);
  return (data ?? []).flatMap((row) =>
    row.profile && (!row.until || Date.parse(row.until) > Date.now())
      ? [
          {
            profile: toProfile(row.profile),
            until: row.until,
            reason: row.reason,
            rule: row.rule,
            since: row.created_at,
          },
        ]
      : [],
  );
}

export type HiddenEntry =
  | {
      kind: 'post';
      id: string;
      title: string;
      href: string;
      author: Profile;
      state: State;
      reason: string;
    }
  | {
      kind: 'comment';
      id: string;
      body: string;
      href: string;
      author: Profile | null;
      state: State;
    };

/** Everything currently hidden by moderators or after reports, so it can be restored. */
export async function getHidden(db: Db): Promise<HiddenEntry[]> {
  const [{ data: posts }, { data: comments }] = await Promise.all([
    db
      .from('posts')
      .select(
        `id, slug, title, moderation, moderation_reason, updated_at, author:profiles!posts_author_id_fkey(${PROFILE})`,
      )
      .neq('moderation', 'visible')
      .order('updated_at', { ascending: false })
      .limit(100),
    db
      .from('comments')
      .select(
        `id, moderation, author:profiles!comments_author_id_fkey(${PROFILE}),
         post:posts(slug, author:profiles!posts_author_id_fkey(handle))`,
      )
      .neq('moderation', 'visible')
      .order('id', { ascending: false })
      .limit(100),
  ]);
  const commentIds = (comments ?? []).map((comment) => String(comment.id));
  const { data: snapshots } = commentIds.length
    ? await db
        .from('moderation_actions')
        .select('target_id, snapshot, created_at')
        .eq('target_type', 'comment')
        .in('target_id', commentIds)
        .not('snapshot', 'is', null)
        .order('created_at', { ascending: false })
    : { data: [] };
  const savedBody = new Map<string, string>();
  for (const row of snapshots ?? []) {
    const body = (row.snapshot as { body?: unknown } | null)?.body;
    if (!savedBody.has(row.target_id) && typeof body === 'string')
      savedBody.set(row.target_id, body);
  }
  return [
    ...(posts ?? []).flatMap((post): HiddenEntry[] => {
      if (!post.author) return [];
      const author = toProfile(post.author);
      return [
        {
          kind: 'post',
          id: post.id,
          title: post.title,
          href: postPath(author.handle, post.slug),
          author,
          state: post.moderation as State,
          reason: post.moderation_reason,
        },
      ];
    }),
    ...(comments ?? []).map((comment): HiddenEntry => ({
      kind: 'comment',
      id: String(comment.id),
      body: savedBody.get(String(comment.id)) ?? '',
      href: comment.post
        ? `${postPath(comment.post.author.handle, comment.post.slug)}#c_${comment.id}`
        : '#',
      author: comment.author ? toProfile(comment.author) : null,
      state: comment.moderation as State,
    })),
  ];
}

export type RankingRow = {
  postId: string;
  title: string;
  slug: string;
  href: string;
  liveAt: string;
  views: number;
  reads: number;
  reactors: number;
  commenters: number;
  recommenders: number;
  interest: number;
  ageHours: number;
  slowness: number;
  score: number;
  ranked: boolean;
};

/** Trending's top, each score in its parts, and the posts taken out of the ranked feeds. */
export async function getRanking(supabase: SupabaseClient<Database>): Promise<RankingRow[]> {
  const { data } = await supabase.rpc('ranking_breakdown', { p_limit: 30 });
  const rows = data ?? [];
  const { data: authors } = rows.length
    ? await supabase
        .from('profiles')
        .select('id, handle')
        .in('id', [...new Set(rows.map((row) => row.author_id))])
    : { data: [] };
  const handles = new Map((authors ?? []).map((author) => [author.id, author.handle]));
  return rows.flatMap((row) => {
    const handle = handles.get(row.author_id);
    if (!handle) return [];
    return [rankingRow(row, postPath(handle, row.slug))];
  });
}

function rankingRow(
  row: Database['public']['Functions']['ranking_breakdown']['Returns'][number],
  href: string,
): RankingRow {
  return {
    postId: row.post_id,
    title: row.title,
    slug: row.slug,
    href,
    liveAt: row.live_at,
    views: row.views,
    reads: row.reads,
    reactors: row.reactors,
    commenters: row.commenters,
    recommenders: row.reposters,
    interest: row.interest,
    ageHours: row.age_hours,
    slowness: row.slowness,
    score: row.score,
    ranked: row.ranked,
  };
}

/** The sites moderators block (src/features/screening), for the Blocked sites tab. */
export async function getBlockedSites(
  queue: Db,
): Promise<Array<{ domain: string; note: string; addedBy: string | null }>> {
  const { data } = await queue.rpc('blocked_sites_list');
  return (data ?? []).map((row) => ({
    domain: row.domain,
    note: row.note,
    addedBy: row.added_by_handle,
  }));
}
