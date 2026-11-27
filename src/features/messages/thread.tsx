'use client';

import { ArrowUp, ChevronLeft, Reply, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from 'react';

import { ReportDialog } from '@features/moderation/report-dialog';
import { Avatar } from '@features/profiles/avatar';
import { profileName, type Profile } from '@features/profiles/types';
import { useShell } from '@features/shell/shell-context';
import { blogPath } from '@shared/lib/paths';
import { useMediaQuery } from '@shared/ui/use-media-query';

import { loadThreadMessages, markConversationRead, sendMessage } from './actions';
import { MessageText } from './message-text';
import { TWO_PANES } from './split';
import { MESSAGE_MAX, type Message, type QuotedMessage } from './types';

/** How often the thread looks for new messages while it's on screen. */
const POLL_MS = 30_000;
/** Within this many pixels of the end, a new message scrolls the thread down to itself. */
const NEAR_END = 160;
/** A keyboard takes a good part of the screen; a browser toolbar sliding away doesn't. */
const KEYBOARD_MIN = 120;
/** How far a bubble is pulled to the left before letting go starts a reply (px). */
const SWIPE_REPLY = 56;

type Props = {
  viewerId: string;
  other: Profile;
  /** Null until the first message. */
  conversationId: string | null;
  initial: Message[];
  hasOlder: boolean;
  /** Friends, so messages can be sent. Otherwise the composer gives way to a line saying so. */
  canSend: boolean;
};

/**
 * A conversation with one friend: their messages on the left, yours on the right, days marked
 * between them, the composer along the bottom. Nothing arrives live: new messages are looked
 * for every half minute, when the tab comes back and after each send. Tapping a message shows
 * when it was sent, Reply and (one of theirs) Report; pulling a bubble to the left replies to it
 * too. A reply carries a quote of what it answers, which leads back to it.
 */
export function Thread({
  viewerId,
  other,
  conversationId: initialConversationId,
  initial,
  hasOlder,
  canSend,
}: Props) {
  const t = useTranslations('Messages');
  const locale = useLocale();
  const timeZone = useTimeZone() ?? 'UTC';
  const { refreshUnread } = useShell();
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const [older, setOlder] = useState(hasOlder);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<number | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  /** A message just jumped to from a quote, marked for a moment. */
  const [flashed, setFlashed] = useState<number | null>(null);
  const [sending, startSending] = useTransition();
  const [loadingOlder, startLoadingOlder] = useTransition();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // A mouse and a keyboard: Enter sends, Shift+Enter breaks the line. On a phone Enter breaks
  // the line and the button sends (the keyboard's return key says so).
  const desk = useMediaQuery('(hover: hover) and (pointer: fine)');
  // Wide, the list of conversations is beside the thread: it's told when this one is read or
  // gets a new message, so its order, last lines and unread marks follow.
  const split = useMediaQuery(TWO_PANES);
  const splitRef = useRef(split);
  splitRef.current = split;
  const refreshList = useCallback(() => {
    if (splitRef.current) router.refresh();
  }, [router]);

  const lastId = messages.length ? messages[messages.length - 1]!.id : null;
  const nearEnd = () =>
    document.documentElement.scrollHeight - window.innerHeight - window.scrollY < NEAR_END;
  // The window, not the end marker: on iOS the window's scroll is the visible area's, which
  // with the keyboard up is what has to move.
  const scrollToEnd = (behavior: ScrollBehavior = 'auto') =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
  // Set when the next render adds messages that should be scrolled to; read once they are on
  // the page. A frame scheduled right after setMessages ran before React had put the new bubble
  // there (the page scrolled to the old end, and the message sat just below it, behind the
  // keyboard), which looked like the message never arriving.
  const followRef = useRef(false);
  const lookedRef = useRef(false);
  useEffect(() => {
    if (!followRef.current) return;
    followRef.current = false;
    scrollToEnd('smooth');
  }, [messages]);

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
      void markConversationRead(id).then(() => {
        refreshUnread();
        refreshList();
      });
    },
    [refreshUnread, refreshList],
  );
  useEffect(() => {
    if (conversationId && initial.some((m) => m.senderId !== viewerId)) markRead(conversationId);
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendNew = useCallback(
    (fresh: Message[]) => {
      if (!fresh.length) return;
      if (nearEnd()) followRef.current = true;
      setMessages((current) => {
        const known = new Set(current.map((m) => m.id));
        const added = fresh.filter((m) => !known.has(m.id));
        return added.length ? [...current, ...added] : current;
      });
      if (fresh.some((m) => m.senderId !== viewerId) && conversationId) markRead(conversationId);
    },
    [conversationId, markRead, viewerId],
  );

  // No live delivery: ask on opening (the page may be the router's copy from an earlier
  // visit), now and then, and when the tab comes back.
  useEffect(() => {
    if (!conversationId) return;
    let stale = false;
    const look = () => {
      if (document.visibilityState !== 'visible' || lastId === null) return;
      loadThreadMessages(conversationId, { after: lastId }).then(
        (result) => {
          if (!stale && result.ok) appendNew(result.messages);
        },
        () => undefined,
      );
    };
    if (!lookedRef.current) {
      lookedRef.current = true;
      look();
    }
    const timer = setInterval(look, POLL_MS);
    window.addEventListener('focus', look);
    return () => {
      stale = true;
      clearInterval(timer);
      window.removeEventListener('focus', look);
    };
  }, [conversationId, lastId, appendNew]);

  // With the keyboard up, Safari moves the visible area down the page rather than shrinking it,
  // and a bar fixed to the bottom ends up under the keyboard: it's moved up by as much. The
  // visible area also moves without a word now and then (after a send scrolls the thread, say),
  // which left the bar hanging above the keyboard: while the field has focus it's looked at a
  // few times a second as well.
  useEffect(() => {
    const view = window.visualViewport;
    const bar = composerRef.current;
    const field = fieldRef.current;
    if (!view || !bar) return;
    let frame = 0;
    let shift = 0;
    let timer = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const keyboard = window.innerHeight - view.height > KEYBOARD_MIN;
        // Down where the pill floats without the keyboard; close above it with one.
        bar.dataset.keyboard = keyboard ? 'up' : 'down';
        const lift = keyboard
          ? Math.max(0, Math.round(window.innerHeight - view.offsetTop - view.height))
          : 0;
        if (lift === shift) return;
        shift = lift;
        bar.style.transform = lift ? `translateY(-${lift}px)` : '';
      });
    };
    const watch = () => {
      place();
      if (!timer) timer = window.setInterval(place, 250);
    };
    const rest = () => {
      clearInterval(timer);
      timer = 0;
      place();
    };
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('scrollend', place);
    field?.addEventListener('focus', watch);
    field?.addEventListener('blur', rest);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
      window.removeEventListener('scroll', place);
      window.removeEventListener('scrollend', place);
      field?.removeEventListener('focus', watch);
      field?.removeEventListener('blur', rest);
      bar.style.transform = '';
    };
  }, []);

  const send = () => {
    // What's in the field now, not what the last render saw: a tap on Send right after a
    // keystroke sent the text without its last letter, and then cleared it.
    const words = (fieldRef.current?.value ?? draft).trim();
    if (!words || sending) return;
    setError(null);
    const answering = replyTo?.id ?? null;
    startSending(async () => {
      const result = await sendMessage(other.id, words, answering);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDraft('');
      setReplyTo(null);
      if (fieldRef.current) fieldRef.current.style.height = '';
      // Sent, though the server may not have managed to read it back: then it's looked for like
      // any new message, and a first message whose thread nobody knows yet reloads the page.
      const thread = result.conversationId ?? conversationId;
      if (!thread) {
        window.location.reload();
        return;
      }
      if (!conversationId) setConversationId(thread);
      const sent = result.message;
      if (sent) {
        followRef.current = true;
        setMessages((current) => [...current, sent]);
      }
      refreshList();
      // A reply may have come in meanwhile (and the message itself, if it wasn't read back).
      const since = lastId;
      if (since !== null) {
        const fresh = await loadThreadMessages(thread, { after: since });
        if (fresh.ok) appendNew(fresh.messages);
      }
    });
  };

  const loadOlder = () => {
    const first = messages[0];
    if (!conversationId || !first || loadingOlder) return;
    startLoadingOlder(async () => {
      const before = document.documentElement.scrollHeight;
      const result = await loadThreadMessages(conversationId, { before: first.id });
      if (!result.ok) return;
      setMessages((current) => [...result.messages, ...current]);
      setOlder(result.more);
      // The page grows above: stay on the message that was at the top.
      requestAnimationFrame(() => {
        window.scrollBy(0, document.documentElement.scrollHeight - before);
      });
    });
  };

  const startReply = (message: Message) => {
    setReplyTo(message);
    setRevealed(null);
    fieldRef.current?.focus();
  };

  // A quote leads back to what it answers, if it's among the messages on the page.
  const jumpTo = (id: number) => {
    const target = document.getElementById(`m-${id}`);
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlashed(id);
    window.setTimeout(() => setFlashed((current) => (current === id ? null : current)), 1400);
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape' && replyTo) {
      event.preventDefault();
      setReplyTo(null);
      return;
    }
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
  const whoWrote = (senderId: string) => (senderId === viewerId ? t('youLabel') : name);
  const quoteText = (quoted: Pick<QuotedMessage, 'body' | 'removed'>) =>
    quoted.removed ? t('removed') : quoted.body.replace(/\s+/g, ' ').trim();

  return (
    <>
      {/* The thread grows up from the composer, like any chat: a short one sits at the bottom of
          the screen, which is also what's on screen once the keyboard takes the lower half on a
          phone (Safari shows the bottom of the page then). The body's room for the pill is taken
          back, since the pill is away here. */}
      <main
        // Clipped sideways: the reply arrow waits beyond the edge of a bubble pulled to the left,
        // and must not make the page scroll that way.
        className={`mx-auto flex min-h-[calc(100dvh-50px)] max-w-[600px] flex-col overflow-x-clip px-4 ${
          canSend ? 'pb-[calc(5.75rem+env(safe-area-inset-bottom))]' : 'pb-12'
        } -mb-[calc(6rem+env(safe-area-inset-bottom))] min-[1025px]:mb-0 min-[1025px]:max-w-none min-[1025px]:px-0`}
      >
        {/* Who it's with, kept in view: back to the list on the left, the friend in the middle.
            Their name opens their blog, which is where blocking (and everything else about them)
            lives: nothing more is needed here. Wide, the list is beside the thread, so there's
            no way back to show, and the bar runs the width of the pane. */}
        <header className="surface-bar sticky top-[50px] z-30 -mx-4 flex h-12 items-center border-b border-line px-2 min-[1025px]:mx-0">
          <Link
            href="/messages"
            aria-label={t('allMessages')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-line/60 hover:text-ink min-[1025px]:hidden"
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
          {/* As wide as the back button, so the name stays in the middle. */}
          <span aria-hidden className="w-9 shrink-0 min-[1025px]:hidden" />
        </header>

        {/* Wide, the conversation keeps to a column in the middle of its pane. */}
        <div className="flex flex-1 flex-col justify-end min-[1025px]:mx-auto min-[1025px]:w-full min-[1025px]:max-w-[720px] min-[1025px]:px-6">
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
                <ol>
                  {items.map((message, index) => {
                    const mine = message.senderId === viewerId;
                    const shown = revealed === message.id;
                    const previous = items[index - 1];
                    const next = items[index + 1];
                    // The last bubble in a run gets the tail-shaped corner. Bubbles in a run sit
                    // close; where the other person takes over there's more room.
                    const last = !next || next.senderId !== message.senderId;
                    const first = !previous || previous.senderId !== message.senderId;
                    const quoted = message.replyTo;
                    return (
                      <li
                        key={message.id}
                        id={`m-${message.id}`}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'} ${
                          !previous ? '' : first ? 'mt-5' : 'mt-1.5'
                        }`}
                      >
                        <SwipeToReply
                          enabled={canSend && !message.removed}
                          onReply={() => startReply(message)}
                          label={t('reply')}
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
                            className={`rounded-[20px] px-4 py-2.5 text-[15px] leading-snug outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-accent ${
                              flashed === message.id ? 'ring-2 ring-accent/70' : ''
                            } ${
                              message.removed
                                ? 'border border-dashed border-line italic text-muted'
                                : mine
                                  ? `bg-accent-fill text-on-accent ${last ? 'rounded-br-md' : ''}`
                                  : `bg-line/60 text-ink ${last ? 'rounded-bl-md' : ''}`
                            }`}
                          >
                            {quoted && !message.removed && (
                              <span
                                role="link"
                                tabIndex={0}
                                aria-label={t('jumpToQuoted')}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  jumpTo(quoted.id);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key !== 'Enter') return;
                                  event.stopPropagation();
                                  jumpTo(quoted.id);
                                }}
                                className={`mb-1.5 block cursor-pointer border-l-2 pl-2 text-[13px] leading-snug ${
                                  mine
                                    ? 'border-on-accent/60 text-on-accent/85'
                                    : 'border-accent text-muted'
                                }`}
                              >
                                <span className="block font-semibold">
                                  {whoWrote(quoted.senderId)}
                                </span>
                                <span className={`line-clamp-2 ${quoted.removed ? 'italic' : ''}`}>
                                  {quoteText(quoted)}
                                </span>
                              </span>
                            )}
                            {message.removed ? (
                              t('removed')
                            ) : (
                              <span className="whitespace-pre-wrap break-words">
                                <MessageText body={message.body} />
                              </span>
                            )}
                          </div>
                        </SwipeToReply>
                        {shown && (
                          <p className="flex gap-4 px-1 pt-1 text-xs text-muted">
                            <time dateTime={message.createdAt}>{timeOf(message.createdAt)}</time>
                            {canSend && !message.removed && (
                              <button
                                type="button"
                                onClick={() => startReply(message)}
                                className="hover:text-ink"
                              >
                                {t('reply')}
                              </button>
                            )}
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
        /* Floating, like the pill it replaces: a capsule for the words and a round button
           beside it, over the thread rather than on a bar of its own. */
        <div
          ref={composerRef}
          data-keyboard="down"
          // Without the keyboard it floats as high as the pill it replaces (mobile-nav.tsx: 1rem
          // off the bottom, raised a little more), not on the screen's edge; with it, just
          // above the keyboard.
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-[calc(1.25rem+env(safe-area-inset-bottom))] data-[keyboard=up]:pb-2"
        >
          {/* Wide, over the conversation's pane only: right of the list (split.tsx: 360px), within
              the panes' width (max-w-shell). */}
          <div className="mx-auto max-w-shell min-[1025px]:pl-[360px]">
            {replyTo && (
              <div className="pointer-events-auto mx-auto mb-2 max-w-[600px] px-4 min-[1025px]:max-w-[720px] min-[1025px]:px-6">
                <div className="surface-float flex items-center gap-3 rounded-2xl border py-2 pl-3 pr-1.5">
                  <Reply size={16} aria-hidden className="shrink-0 text-accent" />
                  <div className="min-w-0 flex-1 text-[13px] leading-snug">
                    <p className="font-semibold">
                      {replyTo.senderId === viewerId
                        ? t('replyingToSelf')
                        : t('replyingTo', { name })}
                    </p>
                    <p className="truncate text-muted">{quoteText(replyTo)}</p>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setReplyTo(null)}
                    aria-label={t('cancelReply')}
                    title={t('cancelReply')}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-line/60 hover:text-ink"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
              className="pointer-events-auto mx-auto flex max-w-[600px] items-end gap-3 px-4 min-[1025px]:max-w-[720px] min-[1025px]:px-6"
            >
              <label className="sr-only" htmlFor="message-field">
                {t('placeholder', { name })}
              </label>
              <div className="surface-float flex min-w-0 flex-1 items-end rounded-[22px] border px-4 py-[7px]">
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
                  draft.trim()
                    ? 'border-accent bg-accent-fill text-on-accent'
                    : 'surface-float text-muted'
                } disabled:opacity-70`}
              >
                <ArrowUp size={20} />
              </button>
            </form>
            {(error || draft.length > MESSAGE_MAX - 200) && (
              <p className="pointer-events-auto mx-auto max-w-[600px] px-5 pt-2 text-xs min-[1025px]:max-w-[720px] min-[1025px]:px-7">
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
        </div>
      )}

      <ReportDialog
        open={reporting !== null}
        onClose={() => setReporting(null)}
        target={{ type: 'message', id: String(reporting ?? '') }}
        subject={t('thisMessage')}
      />
    </>
  );
}

/**
 * A bubble that can be pulled to the left with a finger to answer it, as in other messengers:
 * a reply arrow fades in behind it, and letting go past SWIPE_REPLY starts the reply. Up and
 * down still scroll (the browser keeps vertical panning); a mouse doesn't swipe (it has Reply in
 * the row a click shows). A tap after a pull isn't taken as a tap.
 */
function SwipeToReply({
  enabled,
  onReply,
  label,
  children,
}: {
  enabled: boolean;
  onReply: () => void;
  label: string;
  children: ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const gesture = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(
    null,
  );
  const pulled = useRef(false);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled || event.pointerType === 'mouse') return;
    gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId, horizontal: null };
    pulled.current = false;
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (g.horizontal === null) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        g.horizontal = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      } else if (Math.abs(dy) > 8) {
        g.horizontal = false;
      }
    }
    if (!g.horizontal) return;
    pulled.current = true;
    // Left only, and harder to pull past the point where it would reply.
    const left = Math.max(0, -dx);
    setOffset(left < SWIPE_REPLY ? left : SWIPE_REPLY + (left - SWIPE_REPLY) * 0.3);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    if (g.horizontal && offset >= SWIPE_REPLY) onReply();
    setOffset(0);
  };

  return (
    <div
      className="relative flex max-w-[80%] touch-pan-y"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        gesture.current = null;
        setOffset(0);
      }}
      onClickCapture={(event) => {
        if (!pulled.current) return;
        pulled.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {enabled && (
        <span
          aria-hidden
          title={label}
          className="pointer-events-none absolute -right-9 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-line/70 text-ink"
          style={{
            opacity: Math.min(1, offset / SWIPE_REPLY),
            transform: `translate(${-offset}px, -50%) scale(${offset >= SWIPE_REPLY ? 1 : 0.8})`,
          }}
        >
          <Reply size={15} />
        </span>
      )}
      <div
        className={`min-w-0 ${offset === 0 ? 'transition-transform duration-200 ease-out' : ''}`}
        style={offset ? { transform: `translateX(${-offset}px)` } : undefined}
      >
        {children}
      </div>
    </div>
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
