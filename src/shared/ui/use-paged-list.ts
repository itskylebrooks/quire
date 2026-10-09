'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type PageResult<T> = { items: T[]; nextCursor: string | null };

/**
 * Appends pages to a list: one request at a time, items deduplicated by key (so a post that
 * moves between pages never shows twice), and loading starts when `sentinel` scrolls near view.
 */
export function usePagedList<T>({
  initial,
  initialCursor,
  load,
  keyOf,
}: {
  initial: T[];
  initialCursor: string | null;
  load: (cursor: string) => Promise<PageResult<T>>;
  keyOf: (item: T) => string;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  // A new server render (different tab, search or blog) starts the list over.
  useEffect(() => {
    setItems(initial);
    setCursor(initialCursor);
    setStatus('idle');
  }, [initial, initialCursor]);

  const loadMore = useCallback(async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    setStatus('loading');
    try {
      const page = await load(cursor);
      setItems((current) => {
        const seen = new Set(current.map(keyOf));
        return [...current, ...page.items.filter((item) => !seen.has(keyOf(item)))];
      });
      setCursor(page.nextCursor);
      setStatus('idle');
    } catch {
      setStatus('error');
    } finally {
      busy.current = false;
    }
  }, [cursor, load, keyOf]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || status === 'error') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, status, loadMore]);

  return { items, hasMore: cursor !== null, status, loadMore, sentinel };
}
