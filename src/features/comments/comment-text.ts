export type CommentSegment =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; href: string }
  | { type: 'mention'; text: string; handle: string };

// A URL ends before trailing punctuation that usually belongs to the sentence.
const TOKEN =
  /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'»”])|(^|[^\p{L}\p{N}_@-])@([a-z0-9_-]{3,32})/giu;

/**
 * Splits a comment into text, links and @mentions. Only handles in `knownHandles` become
 * mentions, so typos and email addresses stay plain text. Links are http(s) only.
 */
export function segmentComment(body: string, knownHandles: ReadonlySet<string>): CommentSegment[] {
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
    } else if (handle && knownHandles.has(handle.toLowerCase())) {
      push(body.slice(last, start) + lead);
      segments.push({ type: 'mention', text: `@${handle}`, handle: handle.toLowerCase() });
      last = start + whole.length;
    }
  }
  push(body.slice(last));
  return segments;
}

/** Handles mentioned in a comment, lowercased, at most five (the database notifies five). */
export function mentionedHandles(body: string): string[] {
  const handles = new Set<string>();
  for (const match of body.matchAll(TOKEN)) {
    if (match[3]) handles.add(match[3].toLowerCase());
    if (handles.size === 5) break;
  }
  return [...handles];
}
