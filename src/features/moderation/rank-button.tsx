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
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="whitespace-nowrap rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70"
      >
        {ranked ? t('takeOut') : t('putBack')}
      </button>
      <ModeratorDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => router.refresh()}
        title={ranked ? t('takeOutTitle') : t('putBackTitle')}
        description={ranked ? t('takeOutText') : t('putBackText')}
        confirmLabel={ranked ? t('takeOut') : t('putBack')}
        onConfirm={(reason) => rankPost(postId, !ranked, reason)}
      />
    </>
  );
}
