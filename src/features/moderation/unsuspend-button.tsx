'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { unsuspendAccount } from './moderator-actions';
import { ModeratorDialog } from './moderator-dialog';

export function UnsuspendButton({ profileId, handle }: { profileId: string; handle: string }) {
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
        {t('lift')}
      </button>
      <ModeratorDialog
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => router.refresh()}
        title={t('liftTitle', { handle })}
        description={t('liftText')}
        confirmLabel={t('liftConfirm')}
        onConfirm={(reason) => unsuspendAccount(profileId, reason)}
      />
    </>
  );
}
