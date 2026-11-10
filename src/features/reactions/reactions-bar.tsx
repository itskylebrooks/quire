'use client';

import { Plus, Search, SmilePlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';

import { useDismiss } from '@shared/ui/use-dismiss';
import { Popover } from '@shared/ui/popover';

import {
  FEELING_REACTIONS,
  FUN_REACTIONS,
  isAllowedReaction,
  reactionKey,
  type ReactionChoice,
} from './emoji-list';
import { useReactions } from './reactions-state';

/**
 * A post's reactions as buttons, with a picker for the rest: under the post on its page, and
 * smaller (`compact`) at the foot of a card in the feeds, so a friend's photo can be liked where
 * it's seen. The state comes from the post's ReactionsProvider.
 */
export function ReactionsBar({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('Article');
  const tName = useTranslations('Reactions');
  const state = useReactions();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  useDismiss(pickerRef, pickerOpen, closePicker);
  if (!state) return null;
  const { reactions, signedIn, error, toggle } = state;

  const react = (emoji: string) => {
    setPickerOpen(false);
    toggle(emoji);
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

  // A card's row: small pills with a count once there is one (never a "0"), and the picker's
  // button at the end. The page's bar: tiles with the count under the emoji.
  const tile = compact
    ? 'flex h-8 min-w-8 items-center justify-center gap-1 rounded-full border px-2 text-[15px] leading-none transition'
    : 'flex h-[58px] w-[58px] flex-col items-center justify-center rounded-xl border text-xl transition';
  return (
    <div className={compact ? '' : 'mt-6 border-t border-line pt-6'}>
      <div className={`flex flex-wrap items-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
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
              className={`motion-reveal ${tile} ${
                entry.mine
                  ? compact
                    ? 'border-accent/40 bg-accent-soft active:scale-95'
                    : 'border-ink bg-line/40 active:scale-95'
                  : locked
                    ? 'border-line'
                    : 'border-line hover:border-muted hover:bg-line/30 active:scale-95'
              }`}
            >
              <span aria-hidden>{entry.emoji}</span>
              {compact ? (
                entry.count > 0 && (
                  <span
                    className={`text-[12px] tabular-nums ${entry.mine ? 'text-accent' : 'text-muted'}`}
                  >
                    {entry.count}
                  </span>
                )
              ) : (
                <span className="text-[11px] text-muted">{entry.count}</span>
              )}
            </button>
          );
        })}
        <div ref={pickerRef} className="relative">
          <button
            type="button"
            onClick={() => (signedIn ? setPickerOpen((value) => !value) : state.signIn())}
            aria-label={t('addReaction')}
            title={compact ? t('addReaction') : undefined}
            aria-expanded={pickerOpen}
            className={
              compact
                ? 'flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:text-ink'
                : 'flex h-[58px] w-[58px] items-center justify-center rounded-xl border border-line text-muted hover:border-muted hover:text-ink'
            }
          >
            {compact ? <SmilePlus size={17} aria-hidden /> : <Plus size={20} />}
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
