/** Words per minute for reading time: a relaxed pace for essays. */
const WORDS_PER_MINUTE = 220;

/** Whole minutes to read a post of this many words; never less than one. */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** Edits within this long after publishing (typo fixes) don't make a post "updated". */
const EDIT_GRACE_MS = 10 * 60 * 1000;

/** When to show "Updated" for a post, or null when it hasn't meaningfully changed since. */
export function updatedAt(liveAt: string | null, editedAt: string | null): string | null {
  if (!liveAt || !editedAt) return null;
  return Date.parse(editedAt) - Date.parse(liveAt) > EDIT_GRACE_MS ? editedAt : null;
}
