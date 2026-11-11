'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { blockSite, unblockSite } from './moderator-actions';

export type BlockedSite = { domain: string; note: string; addedBy: string | null };

const inputClass =
  'w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent';

/**
 * Sites whose links wait for a moderator: links to one of them (or a subdomain) in anything
 * written from now on hold it, the way a failed Web Risk lookup does.
 */
export function BlockedSites({ sites }: { sites: BlockedSite[] }) {
  const t = useTranslations('ModerationPage.sites');
  const router = useRouter();
  const [domain, setDomain] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const result = await action();
      setError(result.ok ? null : (result.error ?? null));
      if (result.ok) {
        after?.();
        router.refresh();
      }
    });

  return (
    <div className="mt-6 space-y-4">
      <p className="text-sm text-muted">{t('intro')}</p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(
            () => blockSite(domain, note),
            () => {
              setDomain('');
              setNote('');
            },
          );
        }}
      >
        <input
          value={domain}
          onChange={(event) => setDomain(event.target.value)}
          placeholder={t('domain')}
          aria-label={t('domain')}
          maxLength={300}
          autoCapitalize="none"
          spellCheck={false}
          className={`${inputClass} min-w-0 flex-[2_1_12rem]`}
        />
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t('note')}
          aria-label={t('note')}
          maxLength={200}
          className={`${inputClass} min-w-0 flex-[3_1_12rem]`}
        />
        <button
          type="submit"
          disabled={pending || !domain.trim()}
          className="rounded-lg border border-line px-4 py-2 text-sm disabled:opacity-40"
        >
          {t('block')}
        </button>
      </form>
      {error && <p className="error-mark text-sm text-danger">{error}</p>}
      {sites.length === 0 ? (
        <p className="py-8 text-center text-muted">{t('empty')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {sites.map((site) => (
            <li key={site.domain} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block break-all font-medium">{site.domain}</span>
                {(site.note || site.addedBy) && (
                  <span className="block text-sm text-muted">
                    {site.note}
                    {site.note && site.addedBy && ' · '}
                    {site.addedBy && `@${site.addedBy}`}
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label={t('unblock', { domain: site.domain })}
                disabled={pending}
                onClick={() => run(() => unblockSite(site.domain))}
                className="text-muted hover:text-ink"
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
