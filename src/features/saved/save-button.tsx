'use client';

import { Bookmark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { useLoginHref } from '@shared/lib/use-login-href';

import { savePost, unsavePost } from './actions';

type Props = { postId: string; slug: string; initiallySaved: boolean; signedIn: boolean };

/** Save a post to read later (only you see your list); pressing it again takes it off. */
export function SaveButton({ postId, slug, initiallySaved, signedIn }: Props) {
  const t = useTranslations('Article');
  const router = useRouter();
  const loginHref = useLoginHref();
  const [saved, setSaved] = useState(initiallySaved);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const press = () => {
    if (!signedIn) {
      router.push(loginHref);
      return;
    }
    setError(null);
    const next = !saved;
    setSaved(next);
    startTransition(async () => {
      const result = next ? await savePost(postId, slug) : await unsavePost(postId);
      if (!result.ok) {
        setSaved(!next);
        setError(result.error);
      }
    });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={press}
        disabled={pending}
        aria-pressed={saved}
        title={saved ? t('unsaveTitle') : t('saveTitle')}
        className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
          saved ? 'bg-accent-soft text-accent' : 'bg-line/60 hover:bg-line'
        }`}
      >
        <Bookmark size={16} aria-hidden fill={saved ? 'currentColor' : 'none'} />
        {/* One label; whether it's on the list shows in the filled mark (and aria-pressed). */}
        {t('save')}
      </button>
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
