'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';

import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { useShell } from '@features/shell/shell-context';
import { blogPath, postPath } from '@shared/lib/paths';
import { Modal } from '@shared/ui/modal';

import { type QuickResult, quickSearch } from './actions';
import { MAX_QUERY_LENGTH } from './query';

type Hit = { href: string; kind: 'post' | 'blog'; key: string };

/** Search as a popup (⌘K, the sidebar, or the header on phones): results appear while typing. */
export function SearchDialog() {
  const { search, closeSearch } = useShell();
  const titleId = useId();
  return (
    <Modal
      open={search}
      onClose={closeSearch}
      labelledBy={titleId}
      placement="top"
      blur
      className="max-w-xl"
    >
      <SearchForm titleId={titleId} onClose={closeSearch} />
    </Modal>
  );
}

function SearchForm({ titleId, onClose }: { titleId: string; onClose: () => void }) {
  const t = useTranslations('Search');
  const router = useRouter();
  const [q, setQ] = useState('');
  const [result, setResult] = useState<QuickResult | null>(null);
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const latest = useRef('');

  // Look things up a moment after typing stops; answers to older queries are ignored.
  useEffect(() => {
    const query = q.trim();
    latest.current = query;
    if (!query) {
      setResult(null);
      return;
    }
    const timer = setTimeout(() => {
      startTransition(async () => {
        const found = await quickSearch(query);
        if (latest.current === query) {
          setResult(found);
          setActive(0);
        }
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [q]);

  const hits: Hit[] = [
    ...(result?.posts ?? []).map((post) => ({
      href: postPath(post.authorHandle, post.slug),
      kind: 'post' as const,
      key: `post:${post.id}`,
    })),
    ...(result?.blogs ?? []).map((blog) => ({
      href: blogPath(blog.handle),
      kind: 'blog' as const,
      key: `blog:${blog.id}`,
    })),
  ];
  const allHref = `/search?${new URLSearchParams({ q: q.trim() })}`;

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (!q.trim()) return;
          go(hits[active]?.href ?? allHref);
        }}
        className="flex items-center gap-3 border-b border-line px-4"
      >
        <Search size={18} className="shrink-0 text-muted" aria-hidden />
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          onKeyDown={(event) => {
            // A search field's own Escape only clears it; here Escape closes the popup.
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((index) => Math.min(hits.length, index + 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) => Math.max(0, index - 1));
            }
          }}
          data-autofocus
          type="search"
          maxLength={MAX_QUERY_LENGTH}
          placeholder={t('placeholder')}
          aria-label={t('label')}
          aria-activedescendant={hits[active] ? `${titleId}-${active}` : undefined}
          autoComplete="off"
          className="w-full bg-transparent py-3.5 text-[17px] outline-none placeholder:text-muted"
        />
        <h2 id={titleId} className="sr-only">
          {t('title')}
        </h2>
      </form>
      <div className="max-h-[60vh] overflow-y-auto p-2" role="listbox" aria-label={t('results')}>
        {!q.trim() ? (
          <p className="px-3 py-6 text-center text-sm text-muted">{t('typeToSearch')}</p>
        ) : result && hits.length === 0 && !pending ? (
          <p className="px-3 py-6 text-center text-sm text-muted">{t('nothingFound', { q })}</p>
        ) : (
          <>
            {result && result.posts.length > 0 && (
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">
                {t('posts')}
              </p>
            )}
            {result?.posts.map((post, index) => (
              <button
                key={post.id}
                id={`${titleId}-${index}`}
                type="button"
                role="option"
                aria-selected={active === index}
                onMouseEnter={() => setActive(index)}
                onClick={() => go(postPath(post.authorHandle, post.slug))}
                className={`block w-full rounded-lg px-3 py-2 text-left ${active === index ? 'bg-line/60' : ''}`}
              >
                <span className="block truncate font-display font-semibold">
                  {post.title || t('untitled')}
                </span>
                <span className="block truncate text-sm text-muted">{post.authorName}</span>
              </button>
            ))}
            {result && result.blogs.length > 0 && (
              <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted">
                {t('blogs')}
              </p>
            )}
            {result?.blogs.map((blog, offset) => {
              const index = (result?.posts.length ?? 0) + offset;
              return (
                <button
                  key={blog.id}
                  id={`${titleId}-${index}`}
                  type="button"
                  role="option"
                  aria-selected={active === index}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(blogPath(blog.handle))}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${active === index ? 'bg-line/60' : ''}`}
                >
                  <Avatar profile={blog} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{profileName(blog)}</span>
                    <span className="block truncate text-sm text-muted">@{blog.handle}</span>
                  </span>
                </button>
              );
            })}
            {result && hits.length > 0 && (
              <button
                type="button"
                role="option"
                aria-selected={active === hits.length}
                onMouseEnter={() => setActive(hits.length)}
                onClick={() => go(allHref)}
                className={`mt-1 block w-full rounded-lg px-3 py-2 text-left text-sm text-accent ${active === hits.length ? 'bg-line/60' : ''}`}
              >
                {t('seeAll', { q: q.trim() })}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
