'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { rankPost } from './moderator-actions';
import { ModeratorDialog } from './moderator-dialog';

/** Out of the ranked feeds, or back in: asks for a reason, like every moderation act. */
export function RankButton({ postId, ranked }: { postId: string; ranked: boolean }) {
  const t = useTranslations('ModerationPage.ranking');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // What the dialog asks, fixed when it opens: the post's state changes as it closes, and its
  // words shouldn't switch to the opposite on the way out.
  const [asked, setAsked] = useState(ranked);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAsked(ranked);
          setOpen(true);
        }}
        className="whitespace-nowrap rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70"
      >
        {ranked ? t('takeOut') : t('putBack')}
      </button>
      <ModeratorDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => router.refresh()}
        title={asked ? t('takeOutTitle') : t('putBackTitle')}
        description={asked ? t('takeOutText') : t('putBackText')}
        confirmLabel={asked ? t('takeOut') : t('putBack')}
        onConfirm={(reason) => rankPost(postId, !asked, reason)}
      />
    </>
  );
}
