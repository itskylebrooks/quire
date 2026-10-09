'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';

import { EXPLORE_FIELD_ID, MAX_QUERY_LENGTH, explorePath } from './query';

/**
 * Explore's search field. Results follow the words a moment after typing stops (the address
 * changes, so a result can be linked and Back works); without scripts it's a plain form.
 */
export function ExploreField({ initial, tab }: { initial: string; tab: 'posts' | 'blogs' }) {
  const t = useTranslations('Search');
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const query = q.trim();
    if (query === initial) return;
    const timer = setTimeout(
      () => startTransition(() => router.replace(explorePath(query, tab), { scroll: false })),
      250,
    );
    return () => clearTimeout(timer);
  }, [q, initial, tab, router]);

  return (
    <form
      action="/explore"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(() => router.replace(explorePath(q.trim(), tab), { scroll: false }));
      }}
    >
      <label
        className={`flex items-center gap-2 rounded-full border border-line px-4 py-2.5 transition-colors focus-within:border-accent ${pending ? 'opacity-80' : ''}`}
      >
        <Search size={18} className="shrink-0 text-muted" aria-hidden />
        <input
          id={EXPLORE_FIELD_ID}
          type="search"
          name="q"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          autoFocus={!initial}
          maxLength={MAX_QUERY_LENGTH}
          placeholder={t('placeholder')}
          aria-label={t('label')}
          autoComplete="off"
          className="w-full bg-transparent text-[17px] outline-none placeholder:text-muted"
        />
      </label>
    </form>
  );
}
