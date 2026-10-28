'use client';

import {
  ChartColumn,
  ChevronRight,
  LogOut,
  MessageCircle,
  MessageSquare,
  Settings,
  Shield,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId } from 'react';

import { profileName, type Profile } from '@features/profiles/types';
import { signOut } from '@features/auth/actions';
import { blogPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { HeaderPanel } from '@shared/ui/header-panel';
import { InviteButton } from '@features/invites/invite-dialog';
import { feedbackAvailable } from '@shared/lib/feedback';
import { useFeature } from '@shared/ui/features';

import { type FeedbackWords, openFeedback } from './feedback';

import { useShell } from './shell-context';

const FEEDBACK_WORDS: Array<keyof FeedbackWords> = [
  'formTitle',
  'messageLabel',
  'messagePlaceholder',
  'isRequiredLabel',
  'submitButtonLabel',
  'cancelButtonLabel',
  'successMessageText',
  'addScreenshotButtonLabel',
  'removeScreenshotButtonLabel',
  'highlightToolText',
  'hideToolText',
  'removeHighlightText',
  'errorEmptyMessageText',
  'errorGenericText',
  'errorTimeoutText',
  'errorForbiddenText',
  'errorNoClientText',
];

export function AccountPanel({
  profile,
  moderation,
}: {
  profile: Profile;
  moderation: { openReports: number } | null;
}) {
  const t = useTranslations('Shell');
  const stats = useFeature('stats');
  const explore = useFeature('explore');
  const tInvite = useTranslations('Invite');
  const tFeedback = useTranslations('Feedback');
  const locale = useLocale();
  const router = useRouter();
  const { panel, closePanel, unreadMessages } = useShell();
  const titleId = useId();
  const item = 'flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-line/50';

  return (
    <HeaderPanel open={panel === 'account'} onClose={closePanel} labelledBy={titleId} width={232}>
      {/* The person: a link to their blog, which is where their posts, drafts and lists live. */}
      <Link
        href={blogPath(profile.handle)}
        onClick={closePanel}
        className="flex items-center gap-3 border-b border-line px-5 py-4 transition-colors hover:bg-line/40"
      >
        <Avatar profile={profile} size={40} />
        <span className="min-w-0">
          <span id={titleId} className="block truncate font-semibold">
            {profileName(profile)}
          </span>
          <span className="block truncate text-sm text-muted">@{profile.handle}</span>
        </span>
        {/* It opens your blog. */}
        <ChevronRight size={18} aria-hidden className="ml-auto shrink-0 text-muted" />
      </Link>
      <nav className="p-2 text-[15px]" aria-label={t('accountNav')}>
        {/* Phones: Stats is here (the bar along the bottom has Read later); wide screens have it
            in the home page's side menu. */}
        {stats && (
          <Link href="/stats" className={`${item} min-[1025px]:hidden`} onClick={closePanel}>
            <ChartColumn size={18} aria-hidden /> {t('stats')}
          </Link>
        )}
        {/* Phones, while Explore has the pill's fourth place (see mobile-nav.tsx). */}
        {explore && (
          <Link href="/messages" className={`${item} min-[1025px]:hidden`} onClick={closePanel}>
            <MessageCircle size={18} aria-hidden /> {t('messages')}
            {unreadMessages > 0 && (
              <span
                aria-label={t('messagesUnread')}
                className="ml-auto h-2.5 w-2.5 rounded-full bg-accent"
              />
            )}
          </Link>
        )}
        {!profile.official && (
          <InviteButton className={`${item} w-full text-left`}>
            <UserPlus size={18} aria-hidden /> {tInvite('open')}
          </InviteButton>
        )}
        <Link href="/settings" className={item} onClick={closePanel}>
          <Settings size={18} aria-hidden /> {t('settings')}
        </Link>
        {moderation && (
          <Link href="/moderation" className={item} onClick={closePanel}>
            <Shield size={18} aria-hidden /> {t('moderation')}
            {moderation.openReports > 0 && (
              <span className="ml-auto rounded-full bg-line px-2 text-xs font-semibold leading-5 text-ink">
                {moderation.openReports}
              </span>
            )}
          </Link>
        )}
        {/* Sentry's form, in Quire's words and colors; only where Sentry is set up. */}
        {feedbackAvailable() && (
          <button
            type="button"
            className={`${item} w-full text-left`}
            onClick={() => {
              closePanel();
              const words = Object.fromEntries(
                FEEDBACK_WORDS.map((key) => [key, tFeedback(key)]),
              ) as FeedbackWords;
              void openFeedback(words, { userId: profile.id, locale });
            }}
          >
            <MessageSquare size={18} aria-hidden /> {t('sendFeedback')}
          </button>
        )}
        <button
          type="button"
          className={`${item} w-full text-left`}
          onClick={async () => {
            closePanel();
            await signOut();
            router.replace('/');
            router.refresh();
          }}
        >
          <LogOut size={18} aria-hidden /> {t('signOut')}
        </button>
      </nav>
    </HeaderPanel>
  );
}
