'use client';

import { Check, ChevronDown } from 'lucide-react';
import { type KeyboardEvent, useCallback, useId, useRef, useState } from 'react';

import { Popover } from './popover';
import { useDismiss } from './use-dismiss';

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  /** The option's own language, when it names one (a language picker). */
  lang?: string;
};

type Props<T extends string> = {
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  /** The accessible name (shown as text by the caller, if at all). */
  label: string;
  disabled?: boolean;
  className?: string;
};

/**
 * A dropdown in Quire's own look, replacing the browser's <select>. It follows the
 * "select-only combobox" pattern: focus stays on the button, the arrow keys move through the
 * options, Enter or Space picks one, Escape closes, and typing a letter jumps to an option.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
  className = '',
}: Props<T>) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [active, setActive] = useState(selected);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const show = () => {
    setActive(selected);
    setOpen(true);
  };
  const pick = (index: number) => {
    const option = options[index];
    setOpen(false);
    if (option && option.value !== value) onChange(option.value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const move = (index: number) => {
      event.preventDefault();
      if (!open) show();
      else setActive(Math.min(last, Math.max(0, index)));
    };
    switch (event.key) {
      case 'ArrowDown':
        return move(open ? active + 1 : selected);
      case 'ArrowUp':
        return move(open ? active - 1 : selected);
      case 'Home':
        return open ? move(0) : undefined;
      case 'End':
        return open ? move(last) : undefined;
      case 'Enter':
      case ' ':
        event.preventDefault();
        return open ? pick(active) : show();
      case 'Escape':
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        return;
      case 'Tab':
        return setOpen(false);
      default:
        // Type a letter to jump to the next option starting with it.
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
          const key = event.key.toLocaleLowerCase();
          const start = open ? active : selected;
          for (let step = 1; step <= options.length; step++) {
            const index = (start + step) % options.length;
            if (options[index]!.label.toLocaleLowerCase().startsWith(key)) {
              if (!open) show();
              setActive(index);
              break;
            }
          }
        }
    }
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        // Filled like the theme switch beside it in Settings, not outlined.
        className="flex w-full items-center justify-between gap-2 rounded-xl bg-line/50 px-4 py-2.5 text-left text-sm transition-colors hover:bg-line/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
      >
        <span className="truncate" lang={options[selected]?.lang}>
          {options[selected]?.label}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <Popover open={open} className="w-full min-w-[180px] p-1">
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="max-h-72 overflow-y-auto"
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={option.value === value}
              lang={option.lang}
              // Keep focus on the button, so the keyboard keeps working.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(index)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                index === active ? 'bg-line/60' : ''
              }`}
            >
              {option.label}
              {option.value === value && (
                <Check size={15} aria-hidden className="shrink-0 text-accent" />
              )}
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
