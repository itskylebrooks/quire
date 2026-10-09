'use server';

import type { JSONContent } from '@tiptap/core';
import { type ErrorKey, errorText, fail } from '@i18n/fail';

import { ensureAnchors } from '@features/posts/anchors';
import type { ActionResult } from '@shared/lib/action-result';
import { randomSlug } from '@shared/lib/random-slug';
import { type ServerSupabase, signedInClient } from '@shared/lib/supabase/server';

import { ImportFetchError, fetchAllowed } from './fetch';
import { extractTeletypeArticle } from './html';
import { sniffImage } from './image-type';
import { type ImportSource, classifyImportUrl, isImportImageHost, isTeletypeHost } from './sources';
import { type SourceNode, replaceImages, sourceToDoc } from './to-doc';

export type ImportResult = { url: string } & (
  { ok: true; title: string; postId: string; imagesSkipped: number } | { ok: false; error: string }
);

const MAX_LINKS = 20;
const MAX_PER_DAY = 200;
const MAX_IMAGES = 40;
const PAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_BYTES = 10 * 1024 * 1024;

class ImportError extends Error {
  constructor(readonly key: ErrorKey) {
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
        .from('images')
        .upload(path, bytes, { contentType: kind.type, cacheControl: '31536000' });
      if (error) continue;
      copied.set(src, supabase.storage.from('images').getPublicUrl(path).data.publicUrl);
    } catch {
      // Skip this image; the post still imports.
    }
  }
  return copied;
}

async function importOne(
  supabase: ServerSupabase,
  userId: string,
  source: ImportSource,
): Promise<Omit<Extract<ImportResult, { ok: true }>, 'url'>> {
  const { count } = await supabase
    .from('posts')
    .select('*', { count: 'exact', head: true })
    .eq('author_id', userId)
    .eq('imported_from', source.canonical);
  if (count) throw new ImportError('alreadyImported');

  const { title, nodes } = await loadSource(source);
  let converted: { doc: JSONContent; images: string[] };
  try {
    converted = sourceToDoc(nodes, {
      base: source.canonical,
      headings:
        source.kind === 'telegraph'
          ? { h1: 2, h2: 2, h3: 2, h4: 3, h5: 3, h6: 3 }
          : { h1: 2, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 },
    });
  } catch {
    throw new ImportError('importTooLong');
  }
  const copied = await copyImages(supabase, userId, converted.images);
  const content = ensureAnchors(replaceImages(converted.doc, copied));
  const cleanTitle = title.replace(/\s+/g, ' ').trim().slice(0, 300);

  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase
      .from('posts')
      .insert({
        author_id: userId,
        slug: randomSlug(),
        title: cleanTitle,
        content,
        imported_from: source.canonical,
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

/** Import Telegraph pages and Teletype articles as drafts, one link per line. */
export async function importPosts(
  text: string,
): Promise<ActionResult<{ results: ImportResult[] }>> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  if (typeof text !== 'string' || text.length > 20_000) return fail('tooMuchText');

  const links = [...new Set(text.split(/\s+/).filter(Boolean))];
  if (links.length === 0) return await fail('pasteLink');
  if (links.length > MAX_LINKS) {
    return fail('importMaxLinks', { count: MAX_LINKS });
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: recent } = await supabase
    .from('posts')
    .select('*', { count: 'exact', head: true })
    .eq('author_id', userId)
    .not('imported_from', 'is', null)
    .gte('created_at', since);
  if ((recent ?? 0) + links.length > MAX_PER_DAY) {
    return fail('importDailyLimit', { count: MAX_PER_DAY });
  }

  const results: ImportResult[] = [];
  for (const url of links) {
    const source = classifyImportUrl(url);
    if (!source) {
      results.push({
        url,
        ok: false,
        error: await errorText('importUnsupported'),
      });
      continue;
    }
    try {
      results.push({ url, ...(await importOne(supabase, userId, source)) });
    } catch (error) {
      results.push({
        url,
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
        ),
      });
    }
  }
  return { ok: true, results };
}
