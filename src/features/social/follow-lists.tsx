'use client';

import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';

import { FriendButton } from '@features/friends/friend-button';
import { loadFollowPage } from '@features/paging/actions';
import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { MAX_QUERY_LENGTH } from '@features/search/query';
import { blogPath } from '@shared/lib/paths';
import { LoadMore } from '@shared/ui/load-more';
import { Modal } from '@shared/ui/modal';

import { FollowButton } from './follow-button';
import type { FollowEntry, FollowTab } from './types';

const bold = (chunks: ReactNode) => <b className="font-semibold text-ink">{chunks}</b>;

/**
 * A blog's followers and following, as a dialog over the blog rather than pages of their own:
 * the two counters open it, each list a tab with a search, and on your own blog a third tab,
 * Friends (your private list, managed here). The old addresses (/@handle/followers…) open it too.
 */
export function FollowLists({
  profileId,
  handle,
  name,
  isOwner,
  viewerId,
  counts,
  initial = null,
}: {
  profileId: string;
  handle: string;
  name: string;
  isOwner: boolean;
  viewerId: string | null;
  /** Friends only on the writer's own blog (nobody else ever sees how many). */
  counts: { followers: number; following: number; friends?: number };
  /** Opened by its address. */
  initial?: FollowTab | null;
}) {
  const t = useTranslations('FollowLists');
  const tBlog = useTranslations('Blog');
  const titleId = useId();
  const [tab, setTab] = useState<FollowTab>(initial ?? 'followers');
  const [open, setOpen] = useState(initial !== null);

  const show = (next: FollowTab) => {
    setTab(next);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    // Opened by its address: back to the blog's own, without reloading the page.
    if (/\/(followers|following|friends)$/.test(window.location.pathname)) {
      window.history.replaceState(null, '', blogPath(handle));
    }
  };

  const counter = 'text-left transition-colors hover:text-ink';
  return (
    <>
      <button type="button" onClick={() => show('followers')} className={counter}>
        {tBlog.rich('followers', { count: counts.followers, b: bold })}
      </button>
      {isOwner && counts.friends !== undefined && (
        <button type="button" onClick={() => show('friends')} className={counter}>
          {tBlog.rich('friends', { count: counts.friends, b: bold })}
        </button>
      )}
      <button type="button" onClick={() => show('following')} className={counter}>
        {tBlog.rich('following', { count: counts.following, b: bold })}
      </button>
      <Modal open={open} onClose={close} labelledBy={titleId} className="max-w-[480px]">
        <div className="flex h-[min(640px,85vh)] flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl">
          {/* The tabs are the header; the name stays for screen readers (it names the dialog). */}
          <h2 id={titleId} className="sr-only">
            {name}
          </h2>
          <div className="flex shrink-0 items-center gap-2 border-b border-line pl-6 pr-3">
            <div role="tablist" aria-label={t('label')} className="flex flex-1 gap-6">
              {(isOwner
                ? (['followers', 'following', 'friends'] as const)
                : (['followers', 'following'] as const)
              ).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`relative py-4 text-[15px] ${
                    tab === id ? 'font-medium text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {t(`${id}.tab`)}
                  {tab === id && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-accent" />
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={close}
              aria-label={t('close')}
              className="rounded-md p-1.5 text-muted hover:bg-line/50 hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
          <FollowListPanel
            key={tab}
            profileId={profileId}
            tab={tab}
            isOwner={isOwner}
            viewerId={viewerId}
            onLeave={close}
          />
        </div>
      </Modal>
    </>
  );
}

/** One tab: its search field and the list, loaded a page at a time. */
function FollowListPanel({
  profileId,
  tab,
  isOwner,
  viewerId,
  onLeave,
}: {
  profileId: string;
  tab: FollowTab;
  isOwner: boolean;
  viewerId: string | null;
  onLeave: () => void;
}) {
  const t = useTranslations('FollowLists');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<FollowEntry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const sentinel = useRef<HTMLDivElement>(null);
  // Answers to an older search (or an older page of it) are dropped.
  const generation = useRef(0);

  // The first page, again whenever the search changes (a moment after typing stops).
  useEffect(() => {
    const run = ++generation.current;
    const timer = setTimeout(
      async () => {
        setStatus('loading');
        try {
          const page = await loadFollowPage(profileId, tab, q.trim() || null, null);
          if (run !== generation.current) return;
          setItems(page.items);
          setCursor(page.nextCursor);
          setStatus('idle');
        } catch {
          if (run === generation.current) setStatus('error');
        }
      },
      q ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [profileId, tab, q]);

  const loadMore = useCallback(async () => {
    if (!cursor || status === 'loading') return;
    const run = generation.current;
    setStatus('loading');
    try {
      const page = await loadFollowPage(profileId, tab, q.trim() || null, cursor);
      if (run !== generation.current) return;
      setItems((current) => {
        const seen = new Set((current ?? []).map((entry) => entry.profile.id));
        return [...(current ?? []), ...page.items.filter((entry) => !seen.has(entry.profile.id))];
      });
      setCursor(page.nextCursor);
      setStatus('idle');
    } catch {
      if (run === generation.current) setStatus('error');
    }
  }, [cursor, status, profileId, tab, q]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || status !== 'idle') return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && void loadMore(),
      { rootMargin: '200px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, status, loadMore]);

  return (
    <>
      <div className="shrink-0 px-6 py-3">
        <label className="flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-sm transition-colors focus-within:border-accent">
          <Search size={15} className="shrink-0 text-muted" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            maxLength={MAX_QUERY_LENGTH}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchLabel')}
            autoComplete="off"
            className="w-full bg-transparent outline-none placeholder:text-muted"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={status === 'loading'}>
        {tab === 'friends' && !q && (
          <p className="px-6 pb-2 text-sm text-muted">{t('friends.intro')}</p>
        )}
        {items === null ? null : items.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted">
            {q.trim() ? t('noMatches', { q: q.trim() }) : t(`${tab}.empty`)}
          </p>
        ) : (
          <ul>
            {items.map((entry) => (
              <li key={entry.profile.id} className="flex items-center gap-3 px-6 py-2.5">
                <Link href={blogPath(entry.profile.handle)} onClick={onLeave} tabIndex={-1}>
                  <Avatar profile={entry.profile} size={40} />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    href={blogPath(entry.profile.handle)}
                    onClick={onLeave}
                    className="flex items-center gap-1.5 font-semibold hover:underline"
                  >
                    <span className="truncate">{profileName(entry.profile)}</span>
                  </Link>
                  {/* One tag at most: Friend (your own lists only; nobody else sees it), else
                      Follows you (not on your own Followers, where everyone does), else none. */}
                  <p className="flex items-center gap-1.5 text-sm text-muted">
                    <span className="truncate">@{entry.profile.handle}</span>
                    {isOwner && entry.friend && tab !== 'friends' ? (
                      <span
                        title={t('friendTitle')}
                        className="shrink-0 rounded bg-accent/15 px-1.5 text-[11px] font-medium text-accent"
                      >
                        {t('friend')}
                      </span>
                    ) : (
                      entry.followsYou &&
                      !(isOwner && tab === 'followers') && (
                        <span className="shrink-0 rounded bg-line/70 px-1.5 text-[11px] font-medium">
                          {t('followsYou')}
                        </span>
                      )
                    )}
                  </p>
                </div>
                {tab === 'friends' ? (
                  <FriendButton
                    profileId={entry.profile.id}
                    initiallyFriend
                    size="sm"
                    ariaLabel={profileName(entry.profile)}
                  />
                ) : (
                  viewerId !== entry.profile.id && (
                    <FollowButton
                      profileId={entry.profile.id}
                      initiallyFollowing={entry.viewerFollows}
                      signedIn={!!viewerId}
                      size="sm"
                    />
                  )
                )}
              </li>
            ))}
          </ul>
        )}
        <LoadMore hasMore={cursor !== null} status={status} onLoad={loadMore} sentinel={sentinel} />
      </div>
    </>
  );
}
