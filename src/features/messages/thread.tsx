'use client';

import { ArrowUp, Ban, ChevronLeft, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from 'react';

import { BlockDialog } from '@features/moderation/block-dialog';
import { ReportDialog } from '@features/moderation/report-dialog';
import { Avatar } from '@features/profiles/avatar';
import { profileName, type Profile } from '@features/profiles/types';
import { useShell } from '@features/shell/shell-context';
import { blogPath } from '@shared/lib/paths';
import { Popover } from '@shared/ui/popover';
import { useDismiss } from '@shared/ui/use-dismiss';
import { useMediaQuery } from '@shared/ui/use-media-query';

import { loadMessages, markConversationRead, sendMessage } from './actions';
import { MessageText } from './message-text';
import { MESSAGE_MAX, type Message } from './types';

/** How often the thread looks for new messages while it's on screen. */
const POLL_MS = 30_000;
/** Within this many pixels of the end, a new message scrolls the thread down to itself. */
const NEAR_END = 160;
/** A keyboard takes a good part of the screen; a browser toolbar sliding away doesn't. */
const KEYBOARD_MIN = 120;

type Props = {
  viewerId: string;
  other: Profile;
  /** Null until the first message. */
  conversationId: string | null;
  initial: Message[];
  hasOlder: boolean;
  /** Friends, so messages can be sent. Otherwise the composer gives way to a line saying so. */
  canSend: boolean;
  /** Whether the viewer blocks this person (the menu then offers to unblock). */
  blocking: boolean;
};

/**
 * A conversation with one friend: their messages on the left, yours on the right, days marked
 * between them, the composer along the bottom. Nothing arrives live: new messages are looked
 * for every half minute, when the tab comes back and after each send. Tapping a message shows
 * when it was sent, and (one of theirs) a way to report it.
 */
export function Thread({
  viewerId,
  other,
  conversationId: initialConversationId,
  initial,
  hasOlder,
  canSend: initiallyCanSend,
  blocking,
}: Props) {
  const t = useTranslations('Messages');
  const tModeration = useTranslations('Moderation');
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'UTC';
  const router = useRouter();
  const { refreshUnread } = useShell();
  const [messages, setMessages] = useState(initial);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [older, setOlder] = useState(hasOlder);
  const [canSend, setCanSend] = useState(initiallyCanSend);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<number | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [sending, startSending] = useTransition();
  const [loadingOlder, startLoadingOlder] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(menuRef, menuOpen, closeMenu);
  // A mouse and a keyboard: Enter sends, Shift+Enter breaks the line. On a phone Enter breaks
  // the line and the button sends (the keyboard's return key says so).
  const desk = useMediaQuery('(hover: hover) and (pointer: fine)');

  const lastId = messages.length ? messages[messages.length - 1]!.id : null;
  const nearEnd = () =>
    document.documentElement.scrollHeight - window.innerHeight - window.scrollY < NEAR_END;
  // The window, not the end marker: on iOS the window's scroll is the visible area's, which
  // with the keyboard up is what has to move.
  const scrollToEnd = (behavior: ScrollBehavior = 'auto') =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior });

  // Opens at the newest message, like any chat. Safari puts a page back where it was scrolled
  // last time it was open, after this has run: that's turned off here, and the end is taken
  // again once the page has loaded in full.
  useLayoutEffect(() => {
    const { history } = window;
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const toEnd = () => window.scrollTo(0, document.documentElement.scrollHeight);
    toEnd();
    window.addEventListener('load', toEnd);
    document.fonts?.ready.then(toEnd, () => undefined);
    return () => {
      history.scrollRestoration = restoration;
      window.removeEventListener('load', toEnd);
    };
  }, []);

  // Opening a thread reads it; so does seeing new messages arrive while it's open.
  const markRead = useCallback(
    (id: string) => {
      void markConversationRead(id).then(refreshUnread);
    },
    [refreshUnread],
  );
  useEffect(() => {
    if (conversationId && initial.some((m) => m.senderId !== viewerId)) markRead(conversationId);
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendNew = useCallback(
    (fresh: Message[]) => {
      if (!fresh.length) return;
      const wasNearEnd = nearEnd();
      setMessages((current) => {
        const known = new Set(current.map((m) => m.id));
        const added = fresh.filter((m) => !known.has(m.id));
        return added.length ? [...current, ...added] : current;
      });
      if (fresh.some((m) => m.senderId !== viewerId) && conversationId) markRead(conversationId);
      if (wasNearEnd) requestAnimationFrame(() => scrollToEnd('smooth'));
    },
    [conversationId, markRead, viewerId],
  );

  // No live delivery: ask now and then, and when the tab comes back.
  useEffect(() => {
    if (!conversationId) return;
    let stale = false;
    const look = () => {
      if (document.visibilityState !== 'visible' || lastId === null) return;
      loadMessages(conversationId, { after: lastId }).then(
        (result) => {
          if (!stale && result.ok) appendNew(result.messages);
        },
        () => undefined,
      );
    };
    const timer = setInterval(look, POLL_MS);
    window.addEventListener('focus', look);
    return () => {
      stale = true;
      clearInterval(timer);
      window.removeEventListener('focus', look);
    };
  }, [conversationId, lastId, appendNew]);

  // With the keyboard up, Safari moves the visible area down the page rather than shrinking it,
  // and a bar fixed to the bottom ends up under the keyboard: it's moved up by as much.
  useEffect(() => {
    const view = window.visualViewport;
    const bar = composerRef.current;
    if (!view || !bar) return;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const keyboard = window.innerHeight - view.height > KEYBOARD_MIN;
        const lift = keyboard ? Math.max(0, window.innerHeight - view.offsetTop - view.height) : 0;
        bar.style.transform = lift ? `translateY(-${lift}px)` : '';
      });
    };
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
      window.removeEventListener('scroll', place);
      bar.style.transform = '';
    };
  }, []);

  const send = () => {
    const words = draft.trim();
    if (!words || sending) return;
    setError(null);
    startSending(async () => {
      const result = await sendMessage(other.id, words);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDraft('');
      if (fieldRef.current) fieldRef.current.style.height = '';
      if (!conversationId) setConversationId(result.conversationId);
      setMessages((current) => [...current, result.message]);
      requestAnimationFrame(() => scrollToEnd('smooth'));
      // A reply may have come in meanwhile.
      const since = lastId;
      if (since !== null) {
        const fresh = await loadMessages(result.conversationId, { after: since });
        if (fresh.ok) appendNew(fresh.messages);
      }
    });
  };

  const loadOlder = () => {
    const first = messages[0];
    if (!conversationId || !first || loadingOlder) return;
    startLoadingOlder(async () => {
      const before = document.documentElement.scrollHeight;
      const result = await loadMessages(conversationId, { before: first.id });
      if (!result.ok) return;
      setMessages((current) => [...result.messages, ...current]);
      setOlder(result.more);
      // The page grows above: stay on the message that was at the top.
      requestAnimationFrame(() => {
        window.scrollBy(0, document.documentElement.scrollHeight - before);
      });
    });
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') return;
    if (event.metaKey || event.ctrlKey || (desk && !event.shiftKey)) {
      event.preventDefault();
      send();
    }
  };

  const grow = (field: HTMLTextAreaElement) => {
    field.style.height = '';
    field.style.height = `${Math.min(field.scrollHeight, 160)}px`;
  };

  const name = profileName(other);
  const days = groupByDay(messages, timeZone);
  const dayLabel = (day: string) => {
    const today = dayKey(new Date(), timeZone);
    if (day === today) return t('today');
    if (day === dayKey(new Date(Date.now() - 86_400_000), timeZone)) return t('yesterday');
    const date = new Date(`${day}T12:00:00Z`);
    return date.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
  };
  const timeOf = (at: string) =>
    new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone });

  return (
    <>
      {/* The thread grows up from the composer, like any chat: a short one sits at the bottom of
          the screen, which is also what's on screen once the keyboard takes the lower half on a
          phone (Safari shows the bottom of the page then). The body's room for the pill is taken
          back, since the pill is away here. */}
      <main
        className={`mx-auto flex min-h-[calc(100dvh-50px)] max-w-[600px] flex-col px-4 ${
          canSend ? 'pb-[calc(5rem+env(safe-area-inset-bottom))]' : 'pb-12'
        } -mb-[calc(6rem+env(safe-area-inset-bottom))] min-[1025px]:mb-0`}
      >
        {/* Who it's with, kept in view: back to the list on the left, the friend in the middle
            (their blog), the menu on the right. */}
        <header className="glass-bar sticky top-[50px] z-30 -mx-4 flex h-12 items-center border-b border-line px-2">
          <Link
            href="/messages"
            aria-label={t('allMessages')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink"
          >
            <ChevronLeft size={22} />
          </Link>
          <Link
            href={blogPath(other.handle)}
            className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-2 py-1 hover:bg-line/40"
          >
            <Avatar profile={other} size={28} />
            <span className="truncate font-semibold">{name}</span>
          </Link>
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-label={tModeration('more')}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink"
            >
              <MoreHorizontal size={18} />
            </button>
            <Popover open={menuOpen} placement="bottom-end" className="w-52 p-1.5 text-sm">
              <Link
                href={blogPath(other.handle)}
                className="block w-full rounded-md px-3 py-2 text-left hover:bg-line/50"
                onClick={closeMenu}
              >
                {t('openBlog')}
              </Link>
              <button
                type="button"
                className={`block w-full rounded-md px-3 py-2 text-left hover:bg-line/50 ${blocking ? '' : 'text-danger'}`}
                onClick={() => {
                  closeMenu();
                  setBlockOpen(true);
                }}
              >
                {!blocking && <Ban size={15} aria-hidden className="mr-2 inline align-[-3px]" />}
                {tModeration(blocking ? 'unblockHandle' : 'blockHandle', { handle: other.handle })}
              </button>
            </Popover>
          </div>
        </header>

        <div className="flex flex-1 flex-col justify-end">
          {older && (
            <div className="flex justify-center py-4">
              <button
                type="button"
                onClick={loadOlder}
                disabled={loadingOlder}
                className="rounded-lg border border-line px-4 py-1.5 text-sm text-muted transition-colors hover:border-muted hover:text-ink disabled:opacity-60"
              >
                {t('earlier')}
              </button>
            </div>
          )}

          {messages.length === 0 && (
            <p className="px-4 pt-16 text-center text-sm text-muted">
              {canSend ? t('start', { name }) : t('nothingYet')}
            </p>
          )}

          <ol className="pt-2">
            {days.map(({ day, items }) => (
              <li key={day}>
                <p className="py-3 text-center text-xs font-medium text-muted" aria-hidden>
                  {dayLabel(day)}
                </p>
                <ol className="space-y-1">
                  {items.map((message, index) => {
                    const mine = message.senderId === viewerId;
                    const shown = revealed === message.id;
                    const next = items[index + 1];
                    // The last bubble in a run gets the tail-shaped corner.
                    const last = !next || next.senderId !== message.senderId;
                    return (
                      <li
                        key={message.id}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={shown}
                          onClick={() => setRevealed(shown ? null : message.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setRevealed(shown ? null : message.id);
                            }
                          }}
                          className={`max-w-[80%] rounded-[20px] px-4 py-2.5 text-[15px] leading-snug outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            message.removed
                              ? 'border border-dashed border-line italic text-muted'
                              : mine
                                ? `bg-accent-fill text-on-accent ${last ? 'rounded-br-md' : ''}`
                                : `bg-line/60 text-ink ${last ? 'rounded-bl-md' : ''}`
                          }`}
                        >
                          {message.removed ? (
                            t('removed')
                          ) : (
                            <span className="whitespace-pre-wrap break-words">
                              <MessageText body={message.body} />
                            </span>
                          )}
                        </div>
                        {shown && (
                          <p className="flex gap-3 px-1 pt-1 text-xs text-muted">
                            <time dateTime={message.createdAt}>{timeOf(message.createdAt)}</time>
                            {!mine && !message.removed && (
                              <button
                                type="button"
                                onClick={() => setReporting(message.id)}
                                className="hover:text-ink"
                              >
                                {t('report')}
                              </button>
                            )}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </li>
            ))}
          </ol>
          <div ref={endRef} />

          {!canSend && (
            <p className="mt-8 rounded-xl border border-line px-4 py-4 text-center text-sm text-muted">
              {messages.length ? t('notFriendsAnymore', { name }) : t('notFriends', { name })}
            </p>
          )}
        </div>
      </main>

      {canSend && (
        /* Floating, like the pill it replaces: a glass capsule for the words and a round button
           beside it, over the thread rather than on a bar of its own. */
        <div
          ref={composerRef}
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
            className="pointer-events-auto mx-auto flex max-w-[600px] items-end gap-3 px-4"
          >
            <label className="sr-only" htmlFor="message-field">
              {t('placeholder', { name })}
            </label>
            <div className="glass flex min-w-0 flex-1 items-end rounded-[22px] border px-4 py-[7px]">
              <textarea
                id="message-field"
                ref={fieldRef}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value.slice(0, MESSAGE_MAX));
                  grow(event.target);
                }}
                onKeyDown={onKey}
                rows={1}
                maxLength={MESSAGE_MAX}
                enterKeyHint={desk ? 'send' : 'enter'}
                placeholder={t('placeholder', { name })}
                className="block w-full resize-none bg-transparent py-[3px] text-base leading-snug text-ink outline-none placeholder:text-muted"
              />
            </div>
            <button
              type="submit"
              // Keeps the field focused (and a phone's keyboard up) across a send.
              onMouseDown={(event) => event.preventDefault()}
              disabled={sending || !draft.trim()}
              aria-label={t('send')}
              title={t('send')}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                draft.trim() ? 'border-accent bg-accent-fill text-on-accent' : 'glass text-muted'
              } disabled:opacity-70`}
            >
              <ArrowUp size={20} />
            </button>
          </form>
          {(error || draft.length > MESSAGE_MAX - 200) && (
            <p className="pointer-events-auto mx-auto max-w-[600px] px-5 pt-2 text-xs">
              {error ? (
                <span className="text-danger error-mark">{error}</span>
              ) : (
                <span className="text-muted">
                  {t('left', { count: MESSAGE_MAX - draft.length })}
                </span>
              )}
            </p>
          )}
        </div>
      )}

      <ReportDialog
        open={reporting !== null}
        onClose={() => setReporting(null)}
        target={{ type: 'message', id: String(reporting ?? '') }}
        subject={t('thisMessage')}
      />
      <BlockDialog
        open={blockOpen}
        onClose={() => setBlockOpen(false)}
        profile={other}
        blocked={blocking}
        onChange={(blocked) => {
          // Blocking takes the thread out of your list; unblocking brings it back.
          if (blocked) router.push('/messages');
          else router.refresh();
          setCanSend(false);
        }}
      />
    </>
  );
}

/** The calendar day a moment falls on in a time zone, as YYYY-MM-DD. */
function dayKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function groupByDay(
  messages: Message[],
  timeZone: string,
): Array<{ day: string; items: Message[] }> {
  const groups: Array<{ day: string; items: Message[] }> = [];
  for (const message of messages) {
    const day = dayKey(new Date(message.createdAt), timeZone);
    const current = groups[groups.length - 1];
    if (current && current.day === day) current.items.push(message);
    else groups.push({ day, items: [message] });
  }
  return groups;
}
