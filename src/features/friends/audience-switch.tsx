'use client';

import { Globe, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import type { PostAudience } from '@features/posts/types';

import { setAudience } from './actions';

/** Public or Friends: the one audience choice, one tap, saved at once (live posts too). */
export function AudienceSwitch({
  postId,
  initial,
  exclusive,
  onError,
}: {
  postId: string;
  initial: PostAudience;
  /**
   * Runs the change in turn with the editor's saves (it changes the post's edit version), and
   * takes the new version from it.
   */
  exclusive: (change: () => Promise<string | null>) => Promise<void>;
  onError: (message: string) => void;
}) {
  const t = useTranslations('Friends');
  const [audience, setValue] = useState<PostAudience>(initial);
  const [pending, startTransition] = useTransition();
  const choose = (next: PostAudience) => {
    if (next === audience) return;
    const previous = audience;
    setValue(next);
    startTransition(() =>
      exclusive(async () => {
        const result = await setAudience(postId, next);
        if (result.ok) return result.version;
        setValue(previous);
        onError(result.error);
        return null;
      }),
    );
  };
  const option = (value: PostAudience, Icon: typeof Globe, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={audience === value}
      disabled={pending}
      onClick={() => choose(value)}
      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] transition-colors ${
        audience === value
          ? 'bg-canvas font-medium text-ink shadow-sm'
          : 'text-muted hover:text-ink'
      }`}
    >
      <Icon size={14} aria-hidden /> {label}
    </button>
  );
  return (
    <div
      role="radiogroup"
      aria-label={t('audience')}
      title={audience === 'friends' ? t('friendsHint') : t('publicHint')}
      className="flex rounded-lg bg-line/60 p-0.5"
    >
      {option('public', Globe, t('public'))}
      {option('friends', Users, t('friends'))}
    </div>
  );
}
