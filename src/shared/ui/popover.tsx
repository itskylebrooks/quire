'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

import { usePresence } from './use-presence';

const PLACEMENT = {
  'bottom-start': 'left-0 top-full mt-2 origin-top-left motion-dropdown',
  'bottom-end': 'right-0 top-full mt-2 origin-top-right motion-dropdown',
  'top-start': 'bottom-full left-0 mb-2 origin-bottom-left motion-dropup',
} as const;

type Props = {
  open: boolean;
  placement?: keyof typeof PLACEMENT;
  className?: string;
  role?: string;
  children: ReactNode;
};

/** The least room kept between a popover and the sides of the screen. */
const GUTTER = 16;

/**
 * An animated dropdown positioned against its relatively positioned parent. Dismissal
 * (Escape, outside clicks) stays with the parent, which also wraps the trigger.
 */
export function Popover({
  open,
  placement = 'bottom-start',
  className = '',
  role,
  children,
}: Props) {
  const { mounted, state } = usePresence(open, 150);
  const ref = useRef<HTMLDivElement>(null);

  // A trigger near the side of a phone screen would push it off the edge: slide it sideways
  // until it fits. `translate` leaves `transform` to the open and close animation. One that opens
  // downward near the bottom of the screen opens upward instead, if there's room there.
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.offsetParent?.getBoundingClientRect();
    if (!open || !el || !parent) return;
    const left = parent.left + el.offsetLeft;
    const right = left + el.offsetWidth;
    const max = document.documentElement.clientWidth - GUTTER;
    const shift = right > max ? Math.max(GUTTER - left, max - right) : Math.max(0, GUTTER - left);
    el.style.translate = shift ? `${Math.round(shift)}px 0` : '';

    if (!placement.startsWith('bottom')) return;
    const height = el.offsetHeight + 8; // with its margin
    const roomBelow = window.innerHeight - parent.bottom - GUTTER;
    const roomAbove = parent.top - GUTTER - 50; // below the header
    const up = height > roomBelow && height <= roomAbove;
    el.style.top = up ? 'auto' : '';
    el.style.bottom = up ? '100%' : '';
    el.style.marginTop = up ? '0' : '';
    el.style.marginBottom = up ? '0.5rem' : '';
    el.style.transformOrigin = up ? 'bottom' : '';
  }, [open, mounted, placement]);

  if (!mounted) return null;
  return (
    <div
      ref={ref}
      role={role}
      data-state={state}
      className={`absolute z-40 rounded-xl border border-line bg-canvas shadow-xl ${PLACEMENT[placement]} ${className}`}
    >
      {children}
    </div>
  );
}
