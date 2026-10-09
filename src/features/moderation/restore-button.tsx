'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { moderateComment, moderatePost } from './moderator-actions';
import { ModeratorDialog } from './moderator-dialog';

export function RestoreButton({ kind, id }: { kind: 'post' | 'comment'; id: string }) {
  const t = useTranslations('Moderation');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70"
      >
        {t('restore')}
      </button>
      <ModeratorDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => router.refresh()}
        title={kind === 'post' ? t('restorePostTitle') : t('restoreCommentTitle')}
        description={t('restoreText')}
        confirmLabel={t('restore')}
        onConfirm={(reason) =>
          kind === 'post'
            ? moderatePost(id, false, reason)
            : moderateComment(Number(id), false, reason)
        }
      />
    </>
  );
}
