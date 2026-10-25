'use client';

import { Share } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

/**
 * Share opens the device's own share sheet, with every app the reader uses, rather than a list
 * of networks we'd pick for them. Where there's no sheet (most desktop browsers), it copies the
 * link and says so.
 */
export function ShareButton({ title }: { title: string }) {
  const tr = useTranslations('Article');
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = window.location.href.split('#')[0]!;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        // Closed without sharing: nothing to do. Refused (no sheet after all): copy instead.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked too: the address bar still has the link.
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      className="flex items-center gap-2 rounded-lg bg-line/60 px-4 py-2 text-sm font-medium hover:bg-line"
    >
      <Share size={16} aria-hidden /> {copied ? tr('linkCopied') : tr('share')}
    </button>
  );
}
