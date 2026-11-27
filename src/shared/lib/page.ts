/** One page of a list that loads more as the reader scrolls, and the cursor for the next one. */
export type Page<T> = { items: T[]; nextCursor: string | null };

export const PAGE_SIZE = 20;

/** Trim a fetched page of PAGE_SIZE + 1 rows and say whether more follow. */
export function pageOf<T>(rows: T[]): { items: T[]; more: boolean } {
  return { items: rows.slice(0, PAGE_SIZE), more: rows.length > PAGE_SIZE };
}
