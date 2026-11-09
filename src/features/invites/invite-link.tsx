'use client';

import { Share } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';

import { type InviteLink, getInviteLink, newInviteLink } from './actions';

/**
 * Your invite link, for the invite dialog and the welcome step: fetched while `active`, made if
 * there is none that still works; `renew` replaces it. The address is the browser's own
 * (production, a preview, or this machine).
 */
export function useInviteLink(active: boolean) {
  const [link, setLink] = useState<InviteLink | null>(null);
  const [origin, setOrigin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    if (!active) return;
    // A run this effect has moved on from (the dialog closed, or development's double mount)
    // says nothing: making a link replaces the one before, so only the latest run may show one,
    // or the field would show a link the database no longer knows.
    let stale = false;
    setError(null);
    startTransition(async () => {
      const current = await getInviteLink();
      if (stale) return;
      if (current) setLink(current);
      else {
        const result = await newInviteLink();
        if (stale) return;
        if (result.ok) setLink(result.link);
        else setError(result.error);
      }
    });
    return () => {
      stale = true;
    };
  }, [active]);

  const renew = () =>
    startTransition(async () => {
      const result = await newInviteLink();
      if (result.ok) setLink(result.link);
      else setError(result.error);
    });

  return { link, url: link ? `${origin}${link.path}` : '', error, pending, renew };
}

/**
 * Share (where the browser has Web Share) and Copy for an invite link. `onUsed` hears when it
 * went somewhere, so the welcome step can say Continue instead of Later.
 */
export function InviteShareButtons({ url, onUsed }: { url: string; onUsed?: () => void }) {
  const t = useTranslations('Invite');
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);
  // A new link hasn't been copied yet.
  useEffect(() => setCopied(false), [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onUsed?.();
    } catch {
      // Clipboard blocked: the link is in the field to copy by hand.
    }
  };

  return (
    <>
      {canShare && (
        <button
          type="button"
          disabled={!url}
          onClick={() =>
            void navigator
              .share({ title: 'Quire', text: t('shareText'), url })
              .then(onUsed, () => {})
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:border-ink/70 disabled:opacity-60"
        >
          <Share size={15} aria-hidden /> {t('share')}
        </button>
      )}
      <button
        type="button"
        disabled={!url}
        onClick={() => void copy()}
        className="rounded-lg bg-accent-fill px-5 py-2 text-sm font-medium text-on-accent disabled:opacity-60"
      >
        {copied ? t('copied') : t('copy')}
      </button>
    </>
  );
}
