'use client';

import { Bookmark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { useShell } from '@features/shell/shell-context';
import { useLoginHref } from '@shared/lib/use-login-href';

import { savePost, unsavePost } from './actions';

/**
 * Read later, right on a card: one tap puts the post aside (or takes it off the list), without
 * opening it. Signed out, it leads to signing in. The mark fills while it's on the list.
 */
export function SaveIcon({
  postId,
  slug,
  title,
  initiallySaved,
}: {
  postId: string;
  slug: string;
  title: string;
  initiallySaved: boolean;
}) {
  const t = useTranslations('Article');
  const router = useRouter();
  const loginHref = useLoginHref();
  const { signedIn } = useShell();
  const [saved, setSaved] = useState(initiallySaved);
  const [pending, startTransition] = useTransition();

  const press = () => {
    if (!signedIn) {
      router.push(loginHref);
      return;
    }
    const next = !saved;
    setSaved(next);
    startTransition(async () => {
      const result = next ? await savePost(postId, slug) : await unsavePost(postId);
      if (!result.ok) setSaved(!next);
    });
  };

  return (
    <button
      type="button"
      onClick={press}
      disabled={pending}
      aria-pressed={saved}
      aria-label={t('saveNamed', { title })}
      title={saved ? t('unsaveTitle') : t('saveTitle')}
      className={`-m-1 ml-auto rounded-md p-1 transition-colors disabled:opacity-60 ${
        saved ? 'text-accent' : 'text-muted hover:text-ink'
      }`}
    >
      <Bookmark size={17} aria-hidden fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}
