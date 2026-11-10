'use client';

import { type ReactNode, useEffect, useRef } from 'react';

import { usePresence } from './use-presence';

type Props = {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  /** Panel width in px. */
  width?: number;
  /** A plain panel instead of glass: for a long list that scrolls inside it (notifications). */
  solid?: boolean;
  children: ReactNode;
};

/**
 * A panel that opens under the header, aligned to the right of its row, floating over the page (a shadow, no
 * dimming) and rising into place. Escape or a click outside closes it, and focus moves into the
 * panel and back to the trigger.
 */
export function HeaderPanel({
  open,
  onClose,
  labelledBy,
  width = 380,
  solid = false,
  children,
}: Props) {
  const { mounted, state } = usePresence(open, 200);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (state === 'open') panelRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!open && returnFocus.current) {
      returnFocus.current.focus();
      returnFocus.current = null;
    }
  }, [open]);

  if (!mounted) return null;
  return (
    // data-scroll-lock: the page behind stays put while it is open (see globals.css).
    <div className="fixed inset-x-0 bottom-0 top-[50px] z-50" data-scroll-lock>
      {/* Invisible: a click outside only closes the panel, it doesn't also open what's under it. */}
      <div className="absolute inset-0" onMouseDown={onClose} aria-hidden />
      {/* Under the controls that open it: the header's row keeps to the middle on a wide screen. */}
      <div className="pointer-events-none relative mx-auto h-full max-w-shell">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={labelledBy}
          tabIndex={-1}
          data-state={state}
          style={{ width: `min(${width}px, calc(100vw - 24px))` }}
          className={`motion-panel pointer-events-auto absolute right-3 top-3 max-h-[calc(100vh-74px)] overflow-y-auto rounded-3xl border outline-none ${
            solid ? 'border-line bg-canvas [box-shadow:var(--shadow-float)]' : 'glass glass-thick'
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
