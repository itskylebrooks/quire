import { unzipSync } from 'fflate';

import type { ExportPlatform } from './sources';

/**
 * Reading Substack's and Medium's export files, in the browser: the file never leaves the
 * device; only the posts someone picks are sent, one at a time. What's read here only lists
 * them (title, date, draft or not). The server parses each post's HTML itself, so nothing here
 * is trusted for safety.
 */

export type ExportedPost = {
  /** What it's remembered by once imported, so it's never brought over twice. */
  key: string;
  title: string;
  /** When it was published there (an ISO date), if it was. */
  date: string | null;
  draft: boolean;
  /** Its file inside the export. */
  file: string;
};

export type ReadExport = { posts: ExportedPost[]; html: Map<string, string> };

/** Big enough for any post; larger files are skipped (a post that size is mostly images). */
const MAX_POST_BYTES = 900_000;

const decoder = new TextDecoder();
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
/** A post's file: `posts/…html`, at the top of the export or one folder down. */
const isPostFile = (path: string) => /(^|\/)posts\/[^/]+\.html$/i.test(path);

function unzip(bytes: Uint8Array, wanted: (path: string) => boolean): Record<string, Uint8Array> {
  return unzipSync(bytes, {
    filter: (file) => wanted(file.name) && file.originalSize <= MAX_POST_BYTES,
  });
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Plain text from a small piece of exported HTML (a title). */
export function textFromHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === '#') {
        const point =
          code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : +code.slice(1);
        return Number.isFinite(point) && point > 0 && point < 0x110000
          ? String.fromCodePoint(point)
          : '';
      }
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Rows of a CSV file (quoted fields, doubled quotes and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') {
        field += '"';
        at++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some(Boolean));
}

/**
 * Substack (Settings → Export): `posts.csv` lists every post (id, date, published or not,
 * title), and `posts/<id>.html` holds each one's body.
 */
export function readSubstackExport(bytes: Uint8Array): ReadExport | null {
  const files = unzip(bytes, (path) => isPostFile(path) || /(^|\/)posts\.csv$/i.test(path));
  const csvPath = Object.keys(files).find((path) => /(^|\/)posts\.csv$/i.test(path));
  if (!csvPath) return null;
  const [header, ...rows] = parseCsv(decoder.decode(files[csvPath]));
  if (!header) return null;
  const column = (name: string) => header.indexOf(name);
  const [id, date, published, title] = ['post_id', 'post_date', 'is_published', 'title'].map(
    column,
  );
  if (id < 0) return null;

  const bodies = new Map<string, string>();
  for (const path of Object.keys(files)) {
    if (isPostFile(path)) bodies.set(baseName(path).replace(/\.html$/i, ''), path);
  }
  const posts: ExportedPost[] = [];
  const html = new Map<string, string>();
  for (const row of rows) {
    const postId = row[id]?.trim();
    if (!postId) continue;
    // The file is named by the id, which may or may not carry the slug after a dot.
    const path =
      bodies.get(postId) ??
      [...bodies.entries()].find(([stem]) => stem.split('.')[0] === postId.split('.')[0])?.[1];
    if (!path) continue; // A thread or a podcast without text.
    const draft = published >= 0 && row[published]?.trim().toLowerCase() === 'false';
    const key = `substack:${postId.slice(0, 200)}`;
    posts.push({
      key,
      title: textFromHtml(row[title] ?? ''),
      date: !draft && date >= 0 && row[date] ? row[date].trim() : null,
      draft,
      file: path,
    });
    html.set(key, decoder.decode(files[path]));
  }
  return { posts: newestFirst(posts), html };
}

/** A reply's address is only an id (`/@you/0123abcd4567`); a post's ends in a slug and an id. */
const isMediumReply = (canonical: string) =>
  /\/[0-9a-f]{8,16}$/i.test(canonical) && !/-[0-9a-f]{8,16}$/i.test(canonical);

/**
 * Medium (Settings → Security and apps → Download your information): `posts/` holds an HTML
 * file per post and draft (`draft_…`), and per reply written on others' posts; replies are left
 * out.
 */
export function readMediumExport(bytes: Uint8Array): ReadExport | null {
  const files = unzip(bytes, isPostFile);
  const paths = Object.keys(files);
  if (paths.length === 0) return null;
  const posts: ExportedPost[] = [];
  const html = new Map<string, string>();
  for (const path of paths) {
    const page = decoder.decode(files[path]);
    if (!/data-field="body"/.test(page)) continue;
    const canonical = /<a href="([^"]+)" class="p-canonical"/.exec(page)?.[1] ?? null;
    if (canonical && isMediumReply(canonical)) continue;
    const name = baseName(path);
    const draft = /^draft_/i.test(name);
    const key = (canonical && !draft ? canonical : `medium:${name}`).slice(0, 500);
    posts.push({
      key,
      title: textFromHtml(/<h1 class="p-name">([\s\S]*?)<\/h1>/.exec(page)?.[1] ?? ''),
      date: draft
        ? null
        : (/<time class="dt-published" datetime="([^"]+)"/.exec(page)?.[1] ?? null),
      draft,
      file: path,
    });
    html.set(key, page);
  }
  return posts.length ? { posts: newestFirst(posts), html } : null;
}

export function readExport(platform: ExportPlatform, bytes: Uint8Array): ReadExport | null {
  try {
    return platform === 'substack' ? readSubstackExport(bytes) : readMediumExport(bytes);
  } catch {
    return null; // Not a ZIP, or a damaged one.
  }
}

/** Published posts newest first, then drafts. */
function newestFirst(posts: ExportedPost[]): ExportedPost[] {
  return posts.sort(
    (a, b) => Number(a.draft) - Number(b.draft) || (b.date ?? '').localeCompare(a.date ?? ''),
  );
}
