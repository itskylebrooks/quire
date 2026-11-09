'use client';

import { Plus, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';

import type { ReactionSummary } from '@features/posts/types';
import { toggleReaction } from '@features/reactions/actions';
import { useDismiss } from '@shared/ui/use-dismiss';

import {
  FEELING_REACTIONS,
  FUN_REACTIONS,
  isAllowedReaction,
  reactionKey,
  type ReactionChoice,
} from './emoji-list';
import { isDefaultReaction } from './summary';
import { Popover } from '@shared/ui/popover';
import { useLoginHref } from '@shared/lib/use-login-href';

type Props = { postId: string; initial: ReactionSummary[]; signedIn: boolean };

/** Apply a toggle locally so the bar responds before the server does. */
function applyToggle(list: ReactionSummary[], emoji: string): ReactionSummary[] {
  const existing = list.find((entry) => entry.emoji === emoji);
  const next = existing
    ? list.map((entry) =>
        entry.emoji === emoji
          ? { ...entry, mine: !entry.mine, count: entry.count + (entry.mine ? -1 : 1) }
          : entry,
      )
    : [...list, { emoji, count: 1, mine: true }];
  return next.filter((entry) => entry.count > 0 || isDefaultReaction(entry.emoji));
}

export function ReactionsBar({ postId, initial, signedIn }: Props) {
  const t = useTranslations('Article');
  const tName = useTranslations('Reactions');
  const router = useRouter();
  const loginHref = useLoginHref();
  const [reactions, setReactions] = useState(initial);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const pickerRef = useRef<HTMLDivElement>(null);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  useDismiss(pickerRef, pickerOpen, closePicker);

  const react = (emoji: string) => {
    if (!signedIn) {
      router.push(loginHref);
      return;
    }
    setError(null);
    setPickerOpen(false);
    const previous = reactions;
    setReactions(applyToggle(reactions, emoji));
    startTransition(async () => {
      const result = await toggleReaction(postId, emoji);
      const expectedAdded = !previous.find((entry) => entry.emoji === emoji)?.mine;
      if (!result.ok) {
        setReactions(previous);
        setError(result.error);
      } else if (result.added !== expectedAdded) {
        // Another tab changed it first: take the server's state.
        setReactions(previous);
        router.refresh();
      }
    });
  };

  const name = (emoji: string) => {
    const key = reactionKey(emoji);
    return key ? tName(key as Parameters<typeof tName>[0]) : undefined;
  };
  // A search matches the name in the reader's language, the English key, or the emoji itself.
  const q = query.trim().toLowerCase();
  const matches = (choice: ReactionChoice) =>
    !q ||
    choice.emoji === q ||
    choice.key.toLowerCase().includes(q) ||
    (name(choice.emoji) ?? '').toLowerCase().includes(q);
  const groups = [
    { label: t('pickerFeelings'), choices: FEELING_REACTIONS.filter(matches) },
    { label: t('pickerFun'), choices: FUN_REACTIONS.filter(matches) },
  ].filter((group) => group.choices.length > 0);

  return (
    <div className="mt-6 border-t border-line pt-6">
      <div className="flex flex-wrap items-center gap-2">
        {reactions.map((entry) => {
          // One from before the set can be taken back, not added.
          const locked = !entry.mine && !isAllowedReaction(entry.emoji);
          const label = name(entry.emoji);
          return (
            <button
              key={entry.emoji}
              type="button"
              onClick={() => react(entry.emoji)}
              disabled={locked}
              title={label}
              aria-pressed={entry.mine}
              aria-label={`${label ?? entry.emoji} ${entry.count}`}
              className={`motion-reveal flex h-[58px] w-[58px] flex-col items-center justify-center rounded-xl border text-xl transition ${
                entry.mine
                  ? 'border-ink bg-line/40 active:scale-95'
                  : locked
                    ? 'border-line'
                    : 'border-line hover:border-muted hover:bg-line/30 active:scale-95'
              }`}
            >
              <span aria-hidden>{entry.emoji}</span>
              <span className="text-[11px] text-muted">{entry.count}</span>
            </button>
          );
        })}
        <div ref={pickerRef} className="relative">
          <button
            type="button"
            onClick={() => (signedIn ? setPickerOpen((value) => !value) : router.push(loginHref))}
            aria-label={t('addReaction')}
            aria-expanded={pickerOpen}
            className="flex h-[58px] w-[58px] items-center justify-center rounded-xl border border-line text-muted hover:border-muted hover:text-ink"
          >
            <Plus size={20} />
          </button>
          <Popover
            open={pickerOpen}
            placement="bottom-start"
            className="w-[min(280px,calc(100vw-32px))] p-2"
          >
            <label className="mb-2 flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm">
              <Search size={14} className="text-muted" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('emojiSearch')}
                aria-label={t('emojiSearchLabel')}
                className="w-full bg-transparent outline-none"
              />
            </label>
            {groups.map((group) => (
              <div key={group.label} className="mt-1 first:mt-0">
                <p className="px-1 pb-0.5 text-[11px] text-muted">{group.label}</p>
                <div className="grid grid-cols-7 gap-0.5">
                  {group.choices.map((choice) => (
                    <button
                      key={choice.emoji}
                      type="button"
                      title={name(choice.emoji)}
                      aria-label={name(choice.emoji)}
                      onClick={() => react(choice.emoji)}
                      className="rounded-md p-1 text-xl hover:bg-line/60"
                    >
                      {choice.emoji}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {groups.length === 0 && <p className="px-2 py-3 text-sm text-muted">{t('noEmoji')}</p>}
          </Popover>
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-danger error-mark">{error}</p>}
    </div>
  );
}
