import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { JSONContent } from '@tiptap/core';

import { reportError } from '@shared/lib/report-error';
import { getAdminClient } from '@shared/lib/supabase/admin';
import type { Database } from '@shared/lib/supabase/database.types';

import { commentLinks, postLinks, profileLinks, siteOf } from './links';
import { type Finding, findProblems } from './rules';
import { unsafeLinks } from './web-risk';

type Db = SupabaseClient<Database>;
export type ScreenTarget = 'post' | 'comment' | 'profile';

/** What's checked, with its writer. Null when it's gone or there's nothing to check. */
type Subject = { authorId: string; links: string[] };

async function load(db: Db, type: ScreenTarget, id: string): Promise<Subject | null> {
  if (type === 'post') {
    const { data } = await db
      .from('posts')
      .select('author_id, content, status, moderation')
      .eq('id', id)
      .maybeSingle();
    if (!data || data.status === 'draft' || data.moderation !== 'visible') return null;
    return { authorId: data.author_id, links: postLinks(data.content as JSONContent) };
  }
  if (type === 'comment') {
    const { data } = await db
      .from('comments')
      .select('author_id, body, moderation, deleted_at')
      .eq('id', Number(id))
      .maybeSingle();
    if (!data?.author_id || data.moderation !== 'visible' || data.deleted_at) return null;
    return { authorId: data.author_id, links: commentLinks(data.body) };
  }
  const { data } = await db.from('profiles').select('id, links').eq('id', id).maybeSingle();
  if (!data) return null;
  return { authorId: data.id, links: profileLinks(data.links ?? []) };
}

/** How many of the writer's other comments from the last day link to each site. */
async function sitesToday(db: Db, authorId: string, except: string) {
  const { data } = await db
    .from('comments')
    .select('id, body')
    .eq('author_id', authorId)
    .neq('id', Number(except))
    .gt('created_at', new Date(Date.now() - 86_400_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(300);
  const counts = new Map<string, number>();
  for (const comment of data ?? []) {
    const sites = new Set(commentLinks(comment.body).map(siteOf));
    for (const site of sites) if (site) counts.set(site, (counts.get(site) ?? 0) + 1);
  }
  return counts;
}

/**
 * Check one post, comment or profile, and hold it for a moderator if its links fail: hidden
 * until someone looks (profiles only go to the queue). Returns what was found. Needs the
 * service role; without it, nothing is checked.
 */
export async function screen(type: ScreenTarget, id: string): Promise<Finding[]> {
  const db = getAdminClient();
  if (!db) return [];
  // What the queue says now, so a newer change made meanwhile stays queued.
  const { data: queued } = await db
    .from('screening_queue')
    .select('queued_at')
    .eq('target_type', type)
    .eq('target_id', id)
    .maybeSingle();

  const findings = await check(db, type, id);
  for (const finding of findings) {
    const { error } = await db.rpc('hold_for_review', {
      p_type: type,
      p_id: id,
      p_check: finding.check,
      p_url: finding.url,
    });
    if (error) reportError('screening-hold', error, { type });
  }
  if (queued) {
    await db
      .from('screening_queue')
      .delete()
      .eq('target_type', type)
      .eq('target_id', id)
      .eq('queued_at', queued.queued_at);
  }
  return findings;
}

async function check(db: Db, type: ScreenTarget, id: string): Promise<Finding[]> {
  const subject = await load(db, type, id);
  if (!subject || subject.links.length === 0) return [];
  const [{ data: author }, { data: blocked }, unsafe, earlierToday] = await Promise.all([
    db.from('profiles').select('created_at').eq('id', subject.authorId).maybeSingle(),
    db.from('blocked_sites').select('domain'),
    unsafeLinks(db, subject.links),
    type === 'comment' ? sitesToday(db, subject.authorId, id) : undefined,
  ]);
  return findProblems({
    target: type,
    links: subject.links,
    accountAgeMs: author ? Date.now() - Date.parse(author.created_at) : 0,
    blockedSites: (blocked ?? []).map((row) => row.domain),
    unsafe,
    earlierToday,
  });
}

/**
 * Check something just written, before anyone hears about it. Never fails the request it's
 * part of: a check that breaks is reported, and the next sweep tries again.
 */
export async function screenNow(type: ScreenTarget, id: string | number): Promise<boolean> {
  try {
    return (await screen(type, String(id))).length > 0;
  } catch (error) {
    reportError('screening', error, { type });
    return false;
  }
}

/** Anything queued this long ago that wasn't checked when it was written. */
const SWEEP_AFTER_MS = 30_000;

/**
 * The sweep (run with the push cron): everything queued that no request checked, such as posts
 * written straight through the API, imports, or a check that failed. Also forgets old answers.
 */
export async function screenQueued(limit = 50): Promise<number> {
  const db = getAdminClient();
  if (!db) return 0;
  const { data: due } = await db
    .from('screening_queue')
    .select('target_type, target_id')
    .lt('queued_at', new Date(Date.now() - SWEEP_AFTER_MS).toISOString())
    .order('queued_at')
    .limit(limit);
  let checked = 0;
  for (const row of due ?? []) {
    try {
      await screen(row.target_type as ScreenTarget, row.target_id);
      checked += 1;
    } catch (error) {
      reportError('screening-sweep', error, { type: row.target_type });
    }
  }
  await db.from('link_verdicts').delete().lt('expires_at', new Date().toISOString());
  return checked;
}
