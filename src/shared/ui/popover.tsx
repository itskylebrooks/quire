'use client';

import type { ReactNode } from 'react';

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
  if (!mounted) return null;
  return (
    <div
      role={role}
      data-state={state}
      className={`absolute z-40 rounded-xl border border-line bg-canvas shadow-xl ${PLACEMENT[placement]} ${className}`}
    >
      {children}
    </div>
  );
}
