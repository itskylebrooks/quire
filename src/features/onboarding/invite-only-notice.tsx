import { getTranslations } from 'next-intl/server';

import { signOut } from '@features/auth/actions';

/**
 * The welcome step while Quire isn't open to the public: someone signed in without an invite
 * link, and there is nothing to fill in. They can sign out and come back through an invite.
 */
export async function InviteOnlyNotice() {
  const t = await getTranslations('Welcome');
  return (
    <main className="flex min-h-[calc(100vh-50px)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] text-center">
        <h1 className="display-heading mb-3 text-[32px]">{t('inviteOnlyTitle')}</h1>
        <p className="text-[15px] leading-relaxed text-muted">{t('inviteOnlyText')}</p>
        <form action={signOut} className="mt-8">
          <button
            type="submit"
            className="rounded-lg border border-line px-5 py-2.5 text-sm hover:border-ink/70"
          >
            {t('signOut')}
          </button>
        </form>
      </div>
    </main>
  );
}
