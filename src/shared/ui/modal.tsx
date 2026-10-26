'use client';

import { type ReactNode, useEffect, useRef } from 'react';

import { usePresence } from './use-presence';

type Props = {
  open: boolean;
  onClose: () => void;
  /** id of the element that names the dialog. */
  labelledBy: string;
  role?: 'dialog' | 'alertdialog';
  /** Center (dialogs) or the upper third of the screen (search). */
  placement?: 'center' | 'top';
  /** Blur the page behind, as well as dimming it. */
  blur?: boolean;
  /** The whole screen, on a dark backdrop (the photo viewer). */
  fullscreen?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * A modal on the native <dialog>: the page behind becomes inert (a real focus trap), Escape
 * closes it, focus returns to the trigger, and it fades and scales in and out. Children mount
 * only while it is shown, so forms inside start fresh each time. Mark the field that should
 * take focus with data-autofocus (React's autoFocus runs before the dialog opens).
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  role = 'dialog',
  placement = 'center',
  blur = false,
  fullscreen = false,
  className = '',
  children,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { mounted, state } = usePresence(open, 200);

  useEffect(() => {
    const dialog = ref.current;
    if (!mounted || !dialog) return;
    if (!dialog.open) dialog.showModal();
    // showModal() focuses the first focusable element, and Safari rings it even after a tap
    // (the first tab of the follow lists, say). The dialog itself takes focus instead, Tab moves
    // into it; a form can name a better place with data-autofocus.
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <dialog
      ref={ref}
      role={role}
      aria-labelledby={labelledBy}
      tabIndex={-1}
      data-state={state}
      onCancel={(event) => {
        event.preventDefault(); // Keep it mounted so the closing animation can run.
        onClose();
      }}
      onMouseDown={(event) => {
        // A press on the backdrop (outside the content box) closes it.
        if (event.target === event.currentTarget) onClose();
      }}
      // Its own margins win (!): a dialog placed in a spaced-out column would otherwise take the
      // column's gap as a top margin and sit off center.
      className={`motion-dialog modal ${blur ? 'modal-blur' : ''} ${fullscreen ? '' : placement === 'top' ? '!mx-auto !mb-auto !mt-[14vh]' : '!m-auto'} ${
        fullscreen
          ? 'modal-dark !m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden'
          : 'max-h-[90vh] w-[calc(100%-2rem)] overflow-visible'
      } bg-transparent p-0 text-ink outline-none ${className}`}
    >
      {children}
    </dialog>
  );
}
