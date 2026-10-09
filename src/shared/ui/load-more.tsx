'use client';

import { useTranslations } from 'next-intl';
import type { RefObject } from 'react';

type Props = {
  hasMore: boolean;
  status: 'idle' | 'loading' | 'error';
  onLoad: () => void;
  sentinel: RefObject<HTMLDivElement | null>;
};

/** The end of a paged list: loads automatically when scrolled to, with a button as fallback. */
export function LoadMore({ hasMore, status, onLoad, sentinel }: Props) {
  const t = useTranslations('Common');
  if (!hasMore) return null;
  return (
    <div ref={sentinel} className="flex justify-center px-6 py-6">
      <button
        type="button"
        onClick={onLoad}
        disabled={status === 'loading'}
        className="rounded-lg border border-line px-4 py-2 text-sm text-muted transition-colors hover:border-muted hover:text-ink disabled:opacity-60"
      >
        {status === 'loading'
          ? t('loading')
          : status === 'error'
            ? t('loadMoreFailed')
            : t('loadMore')}
      </button>
    </div>
  );
}
