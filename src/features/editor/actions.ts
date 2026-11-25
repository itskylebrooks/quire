'use server';

import type { JSONContent } from '@tiptap/core';
import { z } from 'zod';
import { fail, failDb, failIssue } from '@i18n/fail';

import { ensureAnchors } from '@features/posts/anchors';
import { buildExcerpt } from '@features/posts/excerpt';
import { isLive } from '@features/posts/live';
import { PublishSettingsSchema, SLUG_PATTERN } from '@features/posts/schema';
import type { PublishSettings } from '@features/posts/types';
import type { ActionResult } from '@shared/lib/action-result';
import { postPath } from '@shared/lib/paths';
import { clientWithViewer } from '@shared/lib/supabase/server';
import { settlePostImages } from '@features/media/settle';
import { splitPost } from './photo-doc';
import { docToJson } from '@shared/lib/supabase/json';
import { emailSoon } from '@features/email/soon';
import { pushSoon } from '@features/push/soon';
import { screenNow } from '@features/screening/screen';

const Doc = z.custom<JSONContent>(
  (value) => typeof value === 'object' && value !== null && (value as JSONContent).type === 'doc',
);

const DraftInput = z.object({
  id: z.string().uuid(),
  title: z.string().max(300),
  content: Doc,
  /** The version the editor last loaded or saved; see editVersion. */
  version: z.string().min(1),
});

export type SaveDraftResult =
  ActionResult<{ version: string }> | { ok: false; conflict: true; error: string };

const conflict = async () => ({ ...(await fail('postConflict')), conflict: true as const });

/**
 * Autosave. Drafts are edited in place; edits to a live post go to post_drafts and stay
 * private until the author publishes again. Each save must name the version it was based on,
 * so a stale tab cannot overwrite newer work.
 */
export async function saveDraft(input: z.input<typeof DraftInput>): Promise<SaveDraftResult> {
  const parsed = DraftInput.safeParse(input);
  if (!parsed.success) return await fail('postUnreadable');
  const { id, title, content, version } = parsed.data;
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signInToSave');

  const { data: post } = await supabase
    .from('posts')
    .select('status, scheduled_at, updated_at, post_drafts(updated_at)')
    .eq('id', id)
    .eq('author_id', userId)
    .maybeSingle();
  if (!post) return await fail('postGone');

  if (!isLive(post)) {
    if (version !== post.updated_at) return conflict();
    const { data, error } = await supabase
      .from('posts')
      .update({ title, content: docToJson(content) })
      .eq('id', id)
      .eq('updated_at', version)
      .select('updated_at')
      .maybeSingle();
    if (error) return await fail('saveFailed');
    return data ? { ok: true, version: data.updated_at } : conflict();
  }

  const pending = post.post_drafts;
  if (version !== (pending?.updated_at ?? 'none')) return conflict();
  const { data, error } = pending
    ? await supabase
        .from('post_drafts')
        .update({ title, content: docToJson(content) })
        .eq('post_id', id)
        .eq('updated_at', version)
        .select('updated_at')
        .maybeSingle()
    : await supabase
        .from('post_drafts')
        .insert({ post_id: id, author_id: userId, title, content: docToJson(content) })
        .select('updated_at')
        .single();
  if (error) return error.code === '23505' ? conflict() : await fail('saveFailed');
  return data ? { ok: true, version: data.updated_at } : conflict();
}

export type PublishInput = PublishSettings;

/** Apply settings and any pending edits, and publish the post: now, or at the chosen time. */
export async function publishPost(
  id: string,
  input: PublishInput,
): Promise<ActionResult<{ url: string | null; version: string }>> {
  const parsed = PublishSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return failIssue(parsed.error.issues);
  }
  const settings = parsed.data;
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signInToPublish');

  const { data: post } = await supabase
    .from('posts')
    .select('status, format, scheduled_at, title, content, post_drafts(title, content)')
    .eq('id', id)
    .eq('author_id', userId)
    .maybeSingle();
  if (!post) return await fail('postGone');

  // Pending edits (live posts only) become the published version.
  const pending = isLive(post) ? post.post_drafts : null;
  const title = (pending?.title ?? post.title).trim();
  // Every published block gets an anchor, so any of them can be linked to.
  const content = ensureAnchors((pending?.content ?? post.content) as JSONContent);
  if (!title) return await fail('titleFirst');
  // A photo post goes out with its photos; words under them are up to the writer.
  if (post.format === 'photo' && splitPost(content).photos.length === 0) {
    return await fail('photosFirst');
  }

  // A post that's out stays out: Update changes it, it can't be scheduled again.
  const status = isLive(post) ? 'published' : settings.status;
  const goesLive = status === 'published';
  const { data: updated, error } = await supabase
    .from('posts')
    .update({
      title,
      content: docToJson(content),
      excerpt: buildExcerpt(content),
      // The database sets published_at from status and scheduled_at.
      status,
      // Public or Friends, chosen here; the photos follow below (settlePostImages).
      audience: settings.audience,
      scheduled_at: status === 'scheduled' ? settings.scheduledAt : null,
      slug: settings.slug,
      preview_image_url: settings.previewImageUrl,
      preview_description: settings.previewDescription,
      social_image_url: settings.socialImageUrl,
      social_title: settings.socialTitle,
      social_description: settings.socialDescription,
      // Up to three pins; the database unpins the oldest when a fourth comes.
      pinned: settings.pinned,
      pin_color: settings.pinned ? settings.pinColor : null,
      comments_enabled: settings.commentsEnabled,
      reactions_enabled: settings.reactionsEnabled,
    })
    .eq('id', id)
    .select('status, scheduled_at, updated_at')
    .single();
  if (error) {
    if (error.code === '23505') return fail('slugTaken');
    if (error.message.includes('scheduled time')) return fail('futureTime');
    return failDb(error, 'publishFailed');
  }
  if (pending) await supabase.from('post_drafts').delete().eq('post_id', id);
  // Photos follow the post's audience (private for a Friends post), new ones included.
  await settlePostImages(id);

  const { error: sectionsError } = await supabase.rpc('set_post_sections', {
    p_post_id: id,
    p_section_ids: settings.sectionIds,
  });
  if (sectionsError) return await fail('sectionsNotSaved');

  const { error: topicsError } = await supabase.rpc('set_post_topics', {
    p_post_id: id,
    p_topics: settings.topics,
  });
  if (topicsError) return await fail('topicsNotSaved');

  // Links are checked before followers hear about it: one that fails holds the post for a
  // moderator (src/features/screening).
  await screenNow('post', id);

  const { data: profile } = await supabase
    .from('profiles')
    .select('handle')
    .eq('id', userId)
    .single();
  // Followers hear about a new post (scheduled ones go out when the cron finds them due).
  pushSoon();
  emailSoon();
  return {
    ok: true,
    url: goesLive && profile ? postPath(profile.handle, settings.slug) : null,
    // Pending edits were applied, so the editor continues from a fresh version.
    version: isLive(updated) ? 'none' : updated.updated_at,
  };
}

/** A scheduled post back to the drafts: it won't go out, and it leaves the blog's pins. */
export async function unschedulePost(id: unknown): Promise<ActionResult<{ version: string }>> {
  if (!z.string().uuid().safeParse(id).success) return fail('postGone');
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return fail('signIn');
  const { data } = await supabase
    .from('posts')
    .update({ status: 'draft', scheduled_at: null, pinned: false, pin_color: null })
    .eq('id', id as string)
    .eq('author_id', userId)
    .eq('status', 'scheduled')
    .gt('scheduled_at', new Date().toISOString())
    .select('updated_at')
    .maybeSingle();
  return data ? { ok: true, version: data.updated_at } : fail('postGone');
}

export async function checkSlug(slug: string, postId: string): Promise<boolean> {
  if (!SLUG_PATTERN.test(slug)) return false;
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return false;
  const { data } = await supabase.rpc('slug_available', { p_slug: slug, p_post_id: postId });
  return data === true;
}

export async function deletePost(id: string): Promise<ActionResult> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  const { error, count } = await supabase
    .from('posts')
    .delete({ count: 'exact' })
    .eq('id', id)
    .eq('author_id', userId);
  if (error || count === 0) return await fail('postDeleteFailed');
  return { ok: true };
}
