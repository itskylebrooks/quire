import 'server-only';

import { SUMMARY_COLUMNS, type SummaryRow, toSummaries } from '@features/posts/queries';
import type { PostSummary } from '@features/posts/types';
import { PROFILE_COLUMNS, toProfile } from '@features/profiles/to-profile';
import { decodeFeedCursor, decodeOffset, encodeFeedCursor, encodeOffset } from '@shared/lib/cursor';
import { PAGE_SIZE, type Page, pageOf } from '@shared/lib/page';
import type { ServerSupabase } from '@shared/lib/supabase/server';

import type { FeedTab } from './types';

/** The topics ranking goes this deep; past it there is nothing more to ask for. */
const TOPICS_DEPTH = 1000;

type TopicPick = { post_id: string; topic: string };

/** Topics-feed picks as cards, each naming the followed topic it came from. */
async function toTopicCards(supabase: ServerSupabase, picks: TopicPick[]): Promise<PostSummary[]> {
  if (picks.length === 0) return [];
  const [{ data: rows }, { data: topics }] = await Promise.all([
    supabase
      .from('listed_posts')
      .select(SUMMARY_COLUMNS)
      .in(
        'id',
        picks.map((pick) => pick.post_id),
      )
      .returns<SummaryRow[]>(),
    supabase.from('topics').select('slug, name'),
  ]);
  const posts = new Map((await toSummaries(supabase, rows ?? [])).map((post) => [post.id, post]));
  const topicName = new Map((topics ?? []).map((row) => [row.slug, row.name]));
  return picks.flatMap((pick) => {
    const post = posts.get(pick.post_id);
    if (!post) return [];
    const fromTopic = { slug: pick.topic, name: topicName.get(pick.topic) ?? pick.topic };
    return [{ ...post, feedKey: `topics:${post.id}`, fromTopic }];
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
    return {
      items: await toTopicCards(supabase, rows),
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
