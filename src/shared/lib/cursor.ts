/**
 * Opaque paging cursors. Keyset cursors point after a (date, id) pair; offset cursors are for
 * lists ranked by a score that cannot be keyed. Decoding validates strictly, because the values
 * end up in database filters: anything malformed reads as "no cursor".
 */

export type KeysetCursor = { at: string; id: string };

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_OFFSET = 1000;

const toBase64Url = (text: string) =>
  btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text: string) => atob(text.replace(/-/g, '+').replace(/_/g, '/'));

export function encodeKeyset(cursor: KeysetCursor): string {
  return toBase64Url(`k|${cursor.at}|${cursor.id}`);
}

export function decodeKeyset(value: unknown): KeysetCursor | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  try {
    const [kind, at, id] = fromBase64Url(value).split('|');
    if (kind !== 'k' || !at || !id || !ISO.test(at) || !UUID.test(id)) return null;
    if (Number.isNaN(Date.parse(at))) return null;
    return { at: new Date(at).toISOString(), id };
  } catch {
    return null;
  }
}

/** A place in the following feed: its time and 'p<uuid>' (each post appears once). */
export type FeedCursor = { at: string; key: string };

const FEED_KEY = /^(p[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|r\d{19})$/;

export function encodeFeedCursor(cursor: FeedCursor): string {
  return toBase64Url(`f|${cursor.at}|${cursor.key}`);
}

export function decodeFeedCursor(value: unknown): FeedCursor | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  try {
    const [kind, at, key] = fromBase64Url(value).split('|');
    if (kind !== 'f' || !at || !key || !ISO.test(at) || !FEED_KEY.test(key)) return null;
    if (Number.isNaN(Date.parse(at))) return null;
    return { at: new Date(at).toISOString(), key };
  } catch {
    return null;
  }
}

export function encodeOffset(offset: number): string {
  return toBase64Url(`o|${offset}`);
}

export function decodeOffset(value: unknown): number | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  try {
    const [kind, raw] = fromBase64Url(value).split('|');
    const offset = Number(raw);
    if (kind !== 'o' || !Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET) return null;
    return offset;
  } catch {
    return null;
  }
}
