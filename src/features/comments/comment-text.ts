export type CommentSegment =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; href: string }
  /** `handle` is the account's current one; null once the account is deleted. */
  | { type: 'mention'; handle: string | null };

/** A comment's mentions: the handle as written, to the account's current one (null: deleted). */
export type Mentions = Readonly<Record<string, string | null>>;

// A URL ends before trailing punctuation that usually belongs to the sentence.
const TOKEN =
  /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'»”])|(^|[^\p{L}\p{N}_@-])@([a-z0-9_-]{3,32})/giu;

/**
 * Splits a comment into text, links and @mentions. Only handles in `mentions` (settled when the
 * comment was written) become mentions, so typos and email addresses stay plain text, and each
 * shows the account's current handle. Links are http(s) only.
 */
export function segmentComment(body: string, mentions: Mentions): CommentSegment[] {
  // A plain object: a handle like "constructor" must not find Object's.
  const known = new Map(Object.entries(mentions));
  const segments: CommentSegment[] = [];
  let last = 0;
  const push = (text: string) => {
    if (!text) return;
    const previous = segments.at(-1);
    if (previous?.type === 'text') previous.text += text;
    else segments.push({ type: 'text', text });
  };

  for (const match of body.matchAll(TOKEN)) {
    const [whole, url, lead = '', handle] = match;
    const start = match.index;
    if (url) {
      push(body.slice(last, start));
      segments.push({ type: 'link', text: url, href: url });
      last = start + whole.length;
    } else if (handle && known.has(handle.toLowerCase())) {
      push(body.slice(last, start) + lead);
      segments.push({ type: 'mention', handle: known.get(handle.toLowerCase()) ?? null });
      last = start + whole.length;
    }
  }
  push(body.slice(last));
  return segments;
}

/** How many people one comment can mention: the database keeps the first five handles written. */
export const MAX_MENTIONS = 5;

/** The first five distinct @handles written, lowercased, in order: the ones that can count. */
export function writtenMentions(body: string): string[] {
  const handles: string[] = [];
  for (const [, url, , handle] of body.matchAll(TOKEN)) {
    if (url || !handle) continue;
    const lower = handle.toLowerCase();
    if (!handles.includes(lower)) handles.push(lower);
    if (handles.length === MAX_MENTIONS) break;
  }
  return handles;
}

/** A comment as it's being written, in runs of plain text and of mentions of real people. */
export type DraftSegment = { text: string; mention: boolean };

/**
 * Splits a draft so the box can mark its mentions: a handle counts when it's one of the first
 * five written and is known to be someone's (`known`, lowercased). The text is kept as typed,
 * character for character, so the marks line up with it.
 */
export function highlightMentions(body: string, known: ReadonlySet<string>): DraftSegment[] {
  const counted = new Set(writtenMentions(body).filter((handle) => known.has(handle)));
  const segments: DraftSegment[] = [];
  let last = 0;
  const push = (text: string, mention: boolean) => {
    if (!text) return;
    const previous = segments.at(-1);
    if (previous && !previous.mention && !mention) previous.text += text;
    else segments.push({ text, mention });
  };
  for (const match of body.matchAll(TOKEN)) {
    const [whole, url, lead = '', handle] = match;
    if (url || !handle || !counted.has(handle.toLowerCase())) continue;
    push(body.slice(last, match.index) + lead, false);
    push(whole.slice(lead.length), true);
    last = match.index + whole.length;
  }
  push(body.slice(last), false);
  return segments;
}

/** The @handle being typed at the caret: where its @ is, where it ends, and what's typed so far. */
export type ActiveMention = { start: number; end: number; query: string };

const TYPING = /(^|[^\p{L}\p{N}_@-])@([a-z0-9_-]{0,32})$/iu;
const HANDLE_REST = /^[a-z0-9_-]*/i;

/** The mention the caret is in, if any: right after an @, or inside the handle that follows. */
export function activeMention(body: string, caret: number): ActiveMention | null {
  const match = TYPING.exec(body.slice(0, caret));
  if (!match) return null;
  const query = match[2] ?? '';
  const start = caret - query.length - 1;
  const rest = HANDLE_REST.exec(body.slice(caret))?.[0] ?? '';
  if (query.length + rest.length > 32) return null;
  return { start, end: caret + rest.length, query: query + rest };
}

/** Puts a picked handle in place of the one being typed, followed by a space; and the caret after it. */
export function insertMention(
  body: string,
  active: ActiveMention,
  handle: string,
): { body: string; caret: number } {
  const after = body.slice(active.end);
  const spaced = after.startsWith(' ') ? after : ` ${after}`;
  const inserted = `@${handle}`;
  return {
    body: body.slice(0, active.start) + inserted + spaced,
    caret: active.start + inserted.length + 1,
  };
}
