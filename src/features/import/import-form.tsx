'use client';

import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { editorPath } from '@shared/lib/paths';

import { type ImportResult, importPosts } from './actions';

/** Settings: bring posts over from Telegraph or Teletype, as drafts to review. */
export function ImportForm({ draftsHref }: { draftsHref: string }) {
  const t = useTranslations('Import');
  const [text, setText] = useState('');
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await importPosts(text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResults(result.results);
      // Keep only the links that didn't import, so they can be fixed and retried.
      setText(
        result.results
          .filter((entry) => !entry.ok)
          .map((entry) => entry.url)
          .join('\n'),
      );
    });
  };

  const imported = results?.filter((entry) => entry.ok).length ?? 0;
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-muted">{t('intro')}</p>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={4}
        placeholder={'https://telegra.ph/My-Page-10-07\nhttps://teletype.in/@you/post'}
        aria-label={t('label')}
        className="w-full rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-[13px] outline-none focus:border-accent"
      />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending || !text.trim()}
          className="rounded-lg bg-accent px-6 py-2.5 text-[15px] font-medium text-white disabled:opacity-60"
        >
          {pending ? t('importing') : t('submit')}
        </button>
        {pending && <span className="text-sm text-muted">{t('slow')}</span>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      {results && (
        <div role="status" className="space-y-2 rounded-lg border border-line p-3 text-sm">
          {imported > 0 && (
            <p>
              {t('imported', { count: imported })}{' '}
              <Link href={draftsHref} className="text-accent hover:underline">
                {t('seeDrafts')}
              </Link>
            </p>
          )}
          <ul className="space-y-1.5">
            {results.map((entry) => (
              <li key={entry.url} className="break-all">
                {entry.ok ? (
                  <>
                    <Check size={14} aria-hidden className="mr-1 inline align-[-2px] text-accent" />
                    <span className="sr-only">{t('ok')}</span>
                    <Link href={editorPath(entry.postId)} className="font-medium hover:underline">
                      {entry.title || t('untitled')}
                    </Link>
                    {entry.imagesSkipped > 0 && (
                      <span className="text-muted">
                        {' '}
                        {t('imagesSkipped', { count: entry.imagesSkipped })}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted">
                    <X size={14} aria-hidden className="mr-1 inline align-[-2px] text-red-500" />
                    <span className="sr-only">{t('failed')}</span>
                    {entry.url}: <span className="text-red-500">{entry.error}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
