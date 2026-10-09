'use client';

import { Share } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useDismiss } from '@shared/ui/use-dismiss';
import { Popover } from '@shared/ui/popover';

const TARGETS: Array<[name: string, build: (url: string, title: string) => string]> = [
  ['Telegram', (u, t) => `https://t.me/share/url?url=${u}&text=${t}`],
  ['X', (u, t) => `https://x.com/intent/post?url=${u}&text=${t}`],
  ['Facebook', (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}`],
  ['VK', (u, t) => `https://vk.com/share.php?url=${u}&title=${t}`],
  ['WhatsApp', (u, t) => `https://wa.me/?text=${t}%20${u}`],
];

export function ShareMenu({ title }: { title: string }) {
  const tr = useTranslations('Article');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  // The page address is only known in the browser (the menu also renders on the server).
  const [pageUrl, setPageUrl] = useState('');
  useEffect(() => setPageUrl(window.location.href.split('#')[0]!), []);
  const url = () => encodeURIComponent(pageUrl);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}

        className="flex items-center gap-2 rounded-lg bg-line/60 px-4 py-2 text-sm font-medium hover:bg-line"
      >
        <Share size={16} aria-hidden /> {tr('share')}
      </button>
      <Popover open={open} placement="top-start" className="w-48 p-1.5 text-sm">
        <button
          type="button"

          className="block w-full rounded-md px-3 py-2 text-left hover:bg-line/50"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(pageUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              // Clipboard blocked: leave the menu open so another option can be used.
            }
          }}
        >
          {copied ? tr('linkCopied') : tr('copyLink')}
        </button>
        {TARGETS.map(([name, build]) => (
          <a
            key={name}

            href={build(url(), encodeURIComponent(title))}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-md px-3 py-2 hover:bg-line/50"
            onClick={close}
          >
            {tr('shareOn', { name })}
          </a>
        ))}
      </Popover>
    </div>
  );
}
