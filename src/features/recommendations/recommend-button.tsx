'use client';

import { ThumbsUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, useTransition } from 'react';

import { useLoginHref } from '@shared/lib/use-login-href';
import { Popover } from '@shared/ui/popover';
import { useDismiss } from '@shared/ui/use-dismiss';

import { recommend, undoRecommend } from './actions';

type Props = {
  postId: string;
  initialCount: number;
  initiallyRecommended: boolean;
  signedIn: boolean;
};

/** Recommend a post to your followers, with an optional note; pressing it again takes it back. */
export function RecommendButton({ postId, initialCount, initiallyRecommended, signedIn }: Props) {
  const t = useTranslations('Article');
  const router = useRouter();
  const loginHref = useLoginHref();
  const [recommended, setRecommended] = useState(initiallyRecommended);
  const [count, setCount] = useState(initialCount);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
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
    if (!recommended) {
      setOpen((value) => !value);
      return;
    }
    startTransition(async () => {
      const result = await undoRecommend(postId);
      if (result.ok) {
        setRecommended(false);
        setCount((value) => Math.max(0, value - 1));
      } else setError(result.error);
    });
  };

  const submit = () =>
    startTransition(async () => {
      const result = await recommend(postId, note);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setRecommended(true);
      setCount((value) => value + 1);
      setOpen(false);
      setNote('');
    });

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={press}
        disabled={pending}
        aria-pressed={recommended}
        aria-expanded={open}
        title={recommended ? t('undoRecommend') : t('recommendTitle')}
        className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
          recommended ? 'bg-accent-soft text-accent' : 'bg-line/60 hover:bg-line'
        }`}
      >
        <ThumbsUp size={16} aria-hidden /> {recommended ? t('recommended') : t('recommend')}
        {count > 0 && <span className="text-muted">{count}</span>}
      </button>
      <Popover open={open} placement="top-start" className="w-[min(320px,calc(100vw-2rem))] p-3">
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          rows={3}
          placeholder={t('recommendNote')}
          aria-label={t('recommendNoteLabel')}
          className="w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') submit();
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{note.length}/500</span>
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="rounded-lg bg-accent-fill px-4 py-1.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {t('recommend')}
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
