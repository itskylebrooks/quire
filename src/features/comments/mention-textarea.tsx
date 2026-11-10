'use client';

import { useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { Popover } from '@shared/ui/popover';

import { type MentionSuggestion, suggestMentions } from './actions';
import {
  type ActiveMention,
  MAX_MENTIONS,
  activeMention,
  highlightMentions,
  insertMention,
  writtenMentions,
} from './comment-text';

/** Waits this long after a keystroke before asking who matches. */
const DEBOUNCE_MS = 120;

type Props = {
  postId: string;
  value: string;
  onChange: (value: string) => void;
  /** Cmd/Ctrl+Enter. */
  onSubmit: () => void;
  /** Handles already settled as mentions (when editing a comment), lowercased. */
  initialKnown?: Iterable<string>;
  autoFocus?: boolean;
  placeholder: string;
  label: string;
};

/**
 * The comment box: a textarea that offers people as soon as @ is typed (friends first, from
 * mention_suggestions) and marks the mentions that will count, so writing one isn't a guess.
 *
 * The marks are drawn on a copy of the text behind the textarea, in transparent ink with a soft
 * background on each mention. The textarea's own text stays what it always was, so even if the
 * copy were a pixel off somewhere, what's typed reads normally.
 */
export function MentionTextarea({
  postId,
  value,
  onChange,
  onSubmit,
  initialKnown = [],
  autoFocus,
  placeholder,
  label,
}: Props) {
  const t = useTranslations('Comments');
  const listId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [known, setKnown] = useState(() => new Set(initialKnown));
  const [active, setActive] = useState<ActiveMention | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<MentionSuggestion[]>([]);
  const [index, setIndex] = useState(0);
  const caretAfterPick = useRef<number | null>(null);

  // Grow with the text instead of scrolling inside, so the marks behind never need to scroll.
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    if (caretAfterPick.current !== null) {
      el.focus();
      el.setSelectionRange(caretAfterPick.current, caretAfterPick.current);
      caretAfterPick.current = null;
    }
  }, [value]);

  // A sixth handle wouldn't count: offer nobody once five are written.
  const room = useMemo(() => {
    if (!active) return false;
    const written = writtenMentions(value);
    return written.length < MAX_MENTIONS || written.includes(active.query.toLowerCase());
  }, [active, value]);
  const query = active && room && dismissed !== active.start ? active.query : null;

  useEffect(() => {
    if (query === null) {
      setSuggestions([]);
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const found = await suggestMentions(postId, query).catch(() => []);
      if (!current) return;
      setSuggestions(found);
      setIndex(0);
      // A handle typed out in full is somebody's: mark it even if it isn't picked.
      const exact = found.find((person) => person.handle.toLowerCase() === query.toLowerCase());
      if (exact) setKnown((prev) => new Set(prev).add(exact.handle.toLowerCase()));
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [postId, query]);

  const open = query !== null && suggestions.length > 0;

  const follow = () => {
    const el = textarea.current;
    if (!el) return;
    const next =
      el.selectionStart === el.selectionEnd ? activeMention(el.value, el.selectionStart) : null;
    setActive((prev) =>
      prev?.start === next?.start && prev?.end === next?.end && prev?.query === next?.query
        ? prev
        : next,
    );
    if (next?.start !== dismissed) setDismissed(null);
  };

  const pick = (person: MentionSuggestion) => {
    if (!active) return;
    const result = insertMention(value, active, person.handle);
    setKnown((prev) => new Set(prev).add(person.handle.toLowerCase()));
    setActive(null);
    setSuggestions([]);
    caretAfterPick.current = result.caret;
    onChange(result.body);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setIndex((i) => (i + step + suggestions.length) % suggestions.length);
        return;
      }
      if ((event.key === 'Enter' && !event.metaKey && !event.ctrlKey) || event.key === 'Tab') {
        const person = suggestions[index];
        if (person) {
          event.preventDefault();
          pick(person);
          return;
        }
      }
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        event.stopPropagation();
        setDismissed(active.start);
        return;
      }
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) onSubmit();
  };

  const segments = highlightMentions(value, known);
  // The copy behind exists only while there's something to mark: otherwise the page would hold
  // the draft twice, for nothing.
  const marked = segments.some((segment) => segment.mention);

  return (
    <div className="relative grid min-w-0 flex-1">
      {marked && (
        <div
          aria-hidden
          className="pointer-events-none col-start-1 row-start-1 min-h-[56px] whitespace-pre-wrap break-words py-1 text-[15px] text-transparent"
        >
          {segments.map((segment, i) =>
            segment.mention ? (
              <span
                key={i}
                className="rounded-[3px] bg-accent-soft shadow-[0_0_0_2px_rgb(var(--color-accent-soft))]"
              >
                {segment.text}
              </span>
            ) : (
              <span key={i}>{segment.text}</span>
            ),
          )}
          {/* A last empty line still takes its height. */}
          {value.endsWith('\n') && ' '}
        </div>
      )}
      <textarea
        ref={textarea}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          follow();
        }}
        onSelect={follow}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        autoFocus={autoFocus}
        rows={2}
        placeholder={placeholder}
        aria-label={label}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${index}` : undefined}
        className="col-start-1 row-start-1 min-h-[56px] w-full resize-none overflow-hidden break-words bg-transparent py-1 text-[15px] outline-none placeholder:text-muted"
      />
      <Popover open={open} className="w-72 max-w-full overflow-hidden p-1">
        <ul id={listId} role="listbox" aria-label={t('mentionList')}>
          {suggestions.map((person, i) => (
            <li
              key={person.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              // Keep the focus (and the caret) in the textarea.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(person)}
              onMouseEnter={() => setIndex(i)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 ${
                i === index ? 'bg-line/60' : ''
              }`}
            >
              <Avatar profile={person} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{profileName(person)}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <span className="truncate">@{person.handle}</span>
                  {person.friend && (
                    <span className="shrink-0 rounded bg-accent-soft px-1.5 text-[11px] font-medium text-accent">
                      {t('mentionFriend')}
                    </span>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
