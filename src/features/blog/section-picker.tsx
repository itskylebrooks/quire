'use client';

import { ChevronDown, Lock } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';

import { Popover } from '@shared/ui/popover';
import { useDismiss } from '@shared/ui/use-dismiss';

export type SectionChoice = {
  href: string;
  label: string;
  /** How many posts it lists for this viewer. */
  count: number;
  current: boolean;
  /** Seen only by the writer and their friends: a lock says why. */
  friendsOnly?: boolean;
};

/**
 * Which part of a page to show, at the start of its search field: "All posts" and the
 * sections, in a menu, so a page with ten sections looks no busier than one with one. Each
 * choice is a link (its own address, as before), carrying the search along.
 */
export function SectionPicker({ choices }: { choices: SectionChoice[] }) {
  const t = useTranslations('Blog');
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  const current = choices.find((choice) => choice.current) ?? choices[0];

  return (
    <div ref={ref} className="relative flex shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${t('section')}: ${current?.label ?? ''}`}
        onClick={() => setOpen((was) => !was)}
        // Filled, against the outlined field it starts: the part you choose, then the part you type.
        className="flex max-w-[11rem] items-center gap-1.5 rounded-l-full border-r border-line bg-line/40 py-2 pl-4 pr-3 text-sm font-medium transition-colors hover:bg-line/70"
      >
        <span className="truncate">{current?.label}</span>
        {current?.friendsOnly && <Lock size={12} aria-hidden className="shrink-0" />}
        <ChevronDown
          size={15}
          aria-hidden
          className={`shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <Popover open={open} className="w-60 p-1">
        <ul aria-label={t('section')} className="max-h-80 overflow-y-auto">
          {choices.map((choice) => (
            <li key={choice.href}>
              <Link
                prefetch={false}
                href={choice.href}
                aria-current={choice.current ? 'page' : undefined}
                onClick={close}
                // The one shown is filled; the count sits on the right, as in a settings list.
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-line/60 ${
                  choice.current ? 'bg-line/60 font-medium' : ''
                }`}
              >
                <span className="truncate">{choice.label}</span>
                {choice.friendsOnly && (
                  <Lock
                    size={12}
                    aria-label={t('friendsSection')}
                    className="shrink-0 text-muted"
                  />
                )}
                <span className="ml-auto shrink-0 pl-3 text-[13px] font-normal tabular-nums text-muted">
                  {choice.count}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
