'use client';

import { ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';

import { useLoginHref } from '@shared/lib/use-login-href';
import { Popover } from '@shared/ui/popover';
import { useDismiss } from '@shared/ui/use-dismiss';

import { repost, undoRepost } from './actions';

type Props = {
  postId: string;
  initialCount: number;
  initiallyReposted: boolean;
  signedIn: boolean;
};

/** Repost, with an optional comment; pressing it again undoes the repost. */
export function RepostButton({ postId, initialCount, initiallyReposted, signedIn }: Props) {
  const t = useTranslations('Article');
  const router = useRouter();
  const loginHref = useLoginHref();
  const [reposted, setReposted] = useState(initiallyReposted);
  const [count, setCount] = useState(initialCount);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const press = () => {
    if (!signedIn) {
      router.push(loginHref);
      return;
    }
    setError(null);
    if (!reposted) {
      setOpen((value) => !value);
      return;
    }
    startTransition(async () => {
      const result = await undoRepost(postId);
      if (result.ok) {
        setReposted(false);
        setCount((value) => Math.max(0, value - 1));
      } else setError(result.error);
    });
  };

  const submit = () =>
    startTransition(async () => {
      const result = await repost(postId, comment);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReposted(true);
      setCount((value) => value + 1);
      setOpen(false);
      setComment('');
    });

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={press}
        disabled={pending}
        aria-pressed={reposted}
        aria-expanded={open}
        title={reposted ? t('undoRepost') : t('repostTitle')}
        className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
          reposted ? 'bg-accent-soft text-accent' : 'bg-line/60 hover:bg-line'
        }`}
      >
        <ThumbsUp size={16} aria-hidden /> {reposted ? t('reposted') : t('repost')}
        {count > 0 && <span className="text-muted">{count}</span>}
      </button>
      <Popover open={open} placement="top-start" className="w-[min(320px,calc(100vw-2rem))] p-3">
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={500}
          rows={3}
          placeholder={t('repostComment')}
          aria-label={t('repostCommentLabel')}
          className="w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') submit();
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{comment.length}/500</span>
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="rounded-lg bg-accent-fill px-4 py-1.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {t('repost')}
          </button>
        </div>
      </Popover>
      {error && (
        <p
          role="alert"
          className="absolute left-0 top-full mt-1 whitespace-nowrap text-xs text-danger error-mark"
        >
          {error}
        </p>
      )}
    </div>
  );
}
