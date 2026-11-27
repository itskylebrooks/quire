'use server';

import type { JSONContent } from '@tiptap/core';
import { type ErrorKey, errorText, fail } from '@i18n/fail';

import { ensureAnchors } from '@features/posts/anchors';
import type { ActionResult } from '@shared/lib/action-result';
import { PUBLIC_BUCKET } from '@shared/lib/media-path';
import { randomSlug } from '@shared/lib/random-slug';
import { type ServerSupabase, clientWithViewer } from '@shared/lib/supabase/server';

import { ImportFetchError, fetchAllowed } from './fetch';
import { extractMediumArticle, extractTeletypeArticle, substackNodes } from './html';
import { sniffImage } from './image-type';
import {
  type ExportPlatform,
  type ImportSource,
  classifyImportUrl,
  isImportImageHost,
  isTeletypeHost,
} from './sources';
import { type SourceNode, replaceImages, sourceToDoc } from './to-doc';

/** One post's outcome, by its key (the link, or its place in an export). */
export type ImportResult = { key: string } & (
  { ok: true; title: string; postId: string; imagesSkipped: number } | { ok: false; error: string }
);

const MAX_PER_DAY = 200;
const MAX_KEYS = 2000;
/** A post's HTML from an export, as sent from the browser (server actions take up to 1 MB). */
const MAX_HTML = 900_000;
const MAX_IMAGES = 40;
const PAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_BYTES = 10 * 1024 * 1024;

class ImportError extends Error {
  constructor(
    readonly key: ErrorKey,
    readonly values?: Record<string, number>,
  ) {
    super(key);
  }
}

async function loadSource(source: ImportSource): Promise<{ title: string; nodes: SourceNode[] }> {
  if (source.kind === 'telegraph') {
    const { bytes } = await fetchAllowed(
      `https://api.telegra.ph/getPage/${source.path}?return_content=true`,
      (host) => host === 'api.telegra.ph',
      { maxBytes: PAGE_BYTES, accept: 'application/json' },
    );
    const body = JSON.parse(new TextDecoder().decode(bytes)) as {
      ok?: boolean;
      result?: { title?: unknown; content?: unknown };
    };
    if (!body.ok || !Array.isArray(body.result?.content)) {
      throw new ImportError('telegraphMissing');
    }
    return { title: String(body.result.title ?? ''), nodes: body.result.content as SourceNode[] };
  }
  const { bytes } = await fetchAllowed(source.url, isTeletypeHost, {
    maxBytes: PAGE_BYTES,
    accept: 'text/html',
  });
  const article = extractTeletypeArticle(new TextDecoder().decode(bytes));
  if (!article) throw new ImportError('teletypeMissing');
  return article;
}

/** Copy images into the author's own storage folder; the ones that fail are left out. */
async function copyImages(
  supabase: ServerSupabase,
  userId: string,
  sources: string[],
): Promise<Map<string, string>> {
  const copied = new Map<string, string>();
  for (const src of sources.slice(0, MAX_IMAGES)) {
    try {
      if (!isImportImageHost(new URL(src).hostname.toLowerCase())) continue;
      const { bytes } = await fetchAllowed(src, isImportImageHost, {
        maxBytes: IMAGE_BYTES,
        accept: 'image/*',
      });
      const kind = sniffImage(bytes);
      if (!kind) continue;
      const path = `${userId}/${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.${kind.ext}`;
      const { error } = await supabase.storage
        .from(PUBLIC_BUCKET)
        .upload(path, bytes, { contentType: kind.type, cacheControl: '31536000' });
      if (error) continue;
      copied.set(src, supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl);
    } catch {
      // Skip this image; the post still imports.
    }
  }
  return copied;
}

type Draft = {
  /** What it's remembered by, so it's never imported twice. */
  key: string;
  title: string;
  nodes: SourceNode[];
  base: string;
  /** Which source headings become Quire's large (2) and small (3) headings. */
  headings: Record<string, 2 | 3>;
};

async function alreadyImported(supabase: ServerSupabase, userId: string, key: string) {
  const { count } = await supabase
    .from('posts')
    .select('*', { count: 'exact', head: true })
    .eq('author_id', userId)
    .eq('imported_from', key);
  return !!count;
}

async function saveDraft(
  supabase: ServerSupabase,
  userId: string,
  draft: Draft,
): Promise<Omit<Extract<ImportResult, { ok: true }>, 'key'>> {
  let converted: { doc: JSONContent; images: string[] };
  try {
    converted = sourceToDoc(draft.nodes, { base: draft.base, headings: draft.headings });
  } catch {
    throw new ImportError('importTooLong');
  }
  const copied = await copyImages(supabase, userId, converted.images);
  const content = ensureAnchors(replaceImages(converted.doc, copied));
  const cleanTitle = draft.title.replace(/\s+/g, ' ').trim().slice(0, 300);

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from('posts')
      .insert({
        author_id: userId,
        slug: randomSlug(),
        title: cleanTitle,
        content,
        imported_from: draft.key,
      })
      .select('id')
      .single();
    if (data) {
      return {
        ok: true,
        title: cleanTitle,
        postId: data.id,
        imagesSkipped: converted.images.length - copied.size,
      };
    }
    if (error?.message.includes('posts_imported_once')) throw new ImportError('alreadyImported');
    if (error?.code !== '23505') break; // Retry only on a slug collision.
  }
  throw new ImportError('draftSaveFailed');
}

/** How many more posts can be imported in the next day. */
async function remainingToday(supabase: ServerSupabase, userId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from('posts')
    .select('*', { count: 'exact', head: true })
    .eq('author_id', userId)
    .not('imported_from', 'is', null)
    .gte('created_at', since);
  return Math.max(0, MAX_PER_DAY - (count ?? 0));
}

/** Runs one import, turning what went wrong into words for the person. */
async function attempt(key: string, run: () => Promise<Omit<ImportResult, 'key'>>) {
  try {
    return { key, ...(await run()) } as ImportResult;
  } catch (error) {
    return {
      key,
      ok: false,
      error: await errorText(
        error instanceof ImportError
          ? error.key
          : error instanceof ImportFetchError ||
              error instanceof SyntaxError ||
              error instanceof TypeError || // Network failure.
              (error instanceof Error && error.name === 'TimeoutError')
            ? 'importUnreadable'
            : 'importFailed',
        error instanceof ImportError ? error.values : undefined,
      ),
    } as ImportResult;
  }
}

async function signedInWithRoom() {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) throw new ImportError('signIn');
  if ((await remainingToday(supabase, userId)) === 0)
    throw new ImportError('importDailyLimit', { count: MAX_PER_DAY });
  return { supabase, userId };
}

/** Before choosing: which of these were imported already, and how many more fit today. */
export async function importStatus(
  keys: string[],
): Promise<ActionResult<{ imported: string[]; remainingToday: number }>> {
  const { supabase, userId } = await clientWithViewer();
  if (!userId) return await fail('signIn');
  if (!Array.isArray(keys) || keys.length > MAX_KEYS) return await fail('invalid');
  const wanted = keys.filter((key) => typeof key === 'string' && key.length <= 500);
  const imported: string[] = [];
  for (let at = 0; at < wanted.length; at += 200) {
    const { data } = await supabase
      .from('posts')
      .select('imported_from')
      .eq('author_id', userId)
      .in('imported_from', wanted.slice(at, at + 200));
    for (const row of data ?? []) if (row.imported_from) imported.push(row.imported_from);
  }
  return { ok: true, imported, remainingToday: await remainingToday(supabase, userId) };
}

/** A Telegraph page or a Teletype article, by its link, as a draft. */
export async function importLink(url: string): Promise<ImportResult> {
  return attempt(String(url), async () => {
    const source = classifyImportUrl(String(url));
    if (!source) throw new ImportError('importUnsupported');
    const { supabase, userId } = await signedInWithRoom();
    if (await alreadyImported(supabase, userId, source.canonical)) {
      throw new ImportError('alreadyImported');
    }
    const { title, nodes } = await loadSource(source);
    return saveDraft(supabase, userId, {
      key: source.canonical,
      title,
      nodes,
      base: source.canonical,
      headings:
        source.kind === 'telegraph'
          ? { h1: 2, h2: 2, h3: 2, h4: 3, h5: 3, h6: 3 }
          : { h1: 2, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 },
    });
  });
}

/**
 * One post from a Substack or Medium export, as a draft. The browser reads the export and sends
 * a post's HTML; it's parsed and converted here like any page from the web.
 */
export async function importExported(
  platform: ExportPlatform,
  post: { key: string; title: string; html: string },
): Promise<ImportResult> {
  const key = String(post?.key ?? '');
  return attempt(key, async () => {
    const prefix = platform === 'substack' ? 'substack:' : 'medium:';
    if (
      (platform !== 'substack' && platform !== 'medium') ||
      key.length > 500 ||
      !(key.startsWith(prefix) || (platform === 'medium' && /^https:\/\/\S+$/.test(key)))
    ) {
      throw new ImportError('invalid');
    }
    if (typeof post.html !== 'string' || post.html.length > MAX_HTML) {
      throw new ImportError('importTooLong');
    }
    const { supabase, userId } = await signedInWithRoom();
    if (await alreadyImported(supabase, userId, key)) throw new ImportError('alreadyImported');
    const given = typeof post.title === 'string' ? post.title : '';
    if (platform === 'substack') {
      return saveDraft(supabase, userId, {
        key,
        title: given,
        nodes: substackNodes(post.html),
        base: 'https://substack.com/',
        headings: { h1: 2, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 },
      });
    }
    const article = extractMediumArticle(post.html);
    if (!article) throw new ImportError('importUnreadable');
    return saveDraft(supabase, userId, {
      key,
      title: article.title || given,
      nodes: article.nodes,
      base: key.startsWith('https://') ? key : 'https://medium.com/',
      headings: { h1: 2, h2: 2, h3: 2, h4: 3, h5: 3, h6: 3 },
    });
  });
}
