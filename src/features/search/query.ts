/** Longest search we accept, and how many words of it we use. */
export const MAX_QUERY_LENGTH = 200;
const MAX_TERMS = 8;
const MAX_TERM_LENGTH = 40;

/** The words of a search: letters and digits only, lowercased, in any script. */
export function searchTerms(query: string): string[] {
  const words =
    query
      .slice(0, MAX_QUERY_LENGTH)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words)].slice(0, MAX_TERMS).map((word) => word.slice(0, MAX_TERM_LENGTH));
}

/**
 * A Postgres tsquery that matches every word, the last one as a prefix so results appear while
 * typing ("ferr" finds "ferrymen"). Built only from sanitized words, so it cannot carry tsquery
 * operators or cause syntax errors. Null when nothing searchable is left.
 */
export function toPrefixTsQuery(query: string): string | null {
  const terms = searchTerms(query);
  if (terms.length === 0) return null;
  return terms.map((term, index) => (index === terms.length - 1 ? `${term}:*` : term)).join(' & ');
}

/** Escape a user string for a literal ILIKE match. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** ⌘K focuses Explore's field when Explore is already open. */
export const EXPLORE_FIELD_ID = 'explore-search';

/** Explore's address for a query (and which results to show). */
export const explorePath = (q: string, tab: 'posts' | 'blogs' = 'posts') => {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (q && tab === 'blogs') params.set('tab', 'blogs');
  const query = params.toString();
  return query ? `/explore?${query}` : '/explore';
};
