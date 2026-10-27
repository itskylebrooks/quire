'use client';

import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';

import { Popover } from '@shared/ui/popover';

import { normalizeLink } from './normalize-link';

type Props = {
  editor: Editor;
  open: boolean;
  onClose: () => void;
  /** Upward from a bar at the bottom of the screen. */
  placement?: 'bottom-start' | 'top-start';
};

/**
 * Add, change or remove a link. With text selected it links the text; with nothing selected
 * it inserts the address itself as a link. Unsafe addresses (javascript:, data:…) are refused.
 */
export function LinkPopover({ editor, open, onClose, placement = 'bottom-start' }: Props) {
  const t = useTranslations('Editor');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const existing = editor.getAttributes('link').href as string | undefined;

  useEffect(() => {
    if (!open) return;
    setValue(existing ?? '');
    setError(null);
    // Focus after the popover mounts.
    const timer = setTimeout(() => inputRef.current?.select(), 0);
    return () => clearTimeout(timer);
  }, [open, existing]);

  const close = () => {
    onClose();
    editor.commands.focus();
  };

  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      onClose();
      return;
    }
    const href = normalizeLink(value);
    if (!href) {
      setError(t('linkInvalid'));
      return;
    }
    const chain = editor.chain().focus().extendMarkRange('link');
    if (editor.state.selection.empty && !existing) {
      chain
        .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      chain.setLink({ href }).run();
    }
    onClose();
  };

  return (
    <Popover open={open} placement={placement} className="z-50 w-[min(340px,calc(100vw-32px))] p-3">
      <form onSubmit={apply} onKeyDown={(event) => event.key === 'Escape' && close()}>
        <label className="block text-xs text-muted" htmlFor="link-input">
          {t('linkLabel')}
        </label>
        <input
          id="link-input"
          ref={inputRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          placeholder="https://example.com"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? 'link-error' : undefined}
          className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        {error && (
          <p id="link-error" className="mt-1.5 text-xs text-danger error-mark">
            {error}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2 text-sm">
          {existing && (
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                onClose();
              }}
              className="rounded-md px-3 py-1 text-muted hover:bg-line/50 hover:text-ink"
            >
              {t('linkRemove')}
            </button>
          )}
          <button
            type="submit"
            className="rounded-md bg-accent-fill px-3 py-1 font-medium text-on-accent"
          >
            {existing ? t('linkUpdate') : t('linkAdd')}
          </button>
        </div>
      </form>
    </Popover>
  );
}
