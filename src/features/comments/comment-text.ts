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
