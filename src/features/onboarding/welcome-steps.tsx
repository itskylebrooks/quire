'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { InviteShareButtons, useInviteLink } from '@features/invites/invite-link';
import { followTopics } from '@features/topics/actions';
import { sortTopics, type Topic, useTopicName } from '@features/topics/types';

/**
 * Right after the handle and name: the person's own invite link, while they're thinking of who
 * should be here. Never in the way: Later goes on in one tap, and the link waits in the account
 * pop-up's "Invite friends".
 */
export function WelcomeInvite({ after }: { after: string }) {
  const t = useTranslations('Welcome');
  const tInvite = useTranslations('Invite');
  const { link, url, error, pending } = useInviteLink(true);
  const [used, setUsed] = useState(false);

  return (
    <div>
      <h1 className="display-heading mb-2 text-center text-[32px]">{t('inviteTitle')}</h1>
      <p className="mb-8 text-center text-sm text-muted">{t('inviteText')}</p>
      <label className="block">
        <span className="text-sm font-medium">{tInvite('linkLabel')}</span>
        <input
          readOnly
          value={url}
          placeholder={pending && !link ? tInvite('loading') : ''}
          onFocus={(event) => event.target.select()}
          className="mt-1.5 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger error-mark">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <InviteShareButtons url={url} onUsed={() => setUsed(true)} />
      </div>
      <p className="mt-8 text-center text-sm">
        <Link href={after} className="text-muted hover:text-ink">
          {used ? t('continue') : t('later')}
        </Link>
      </p>
    </div>
  );
}

/**
 * Topics, while the feature is on: optional, they fill the Topics feed, and can be followed
 * later on Explore and topic pages. Saving them can't hold anyone up: on it goes either way.
 */
export function WelcomeTopics({ topics, next }: { topics: Topic[]; next: string }) {
  const t = useTranslations('Welcome');
  const router = useRouter();
  const topicName = useTopicName();
  const locale = useLocale();
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  const finish = () =>
    startTransition(async () => {
      if (picked.length > 0) await followTopics(picked).catch(() => null);
      router.push(next);
    });

  return (
    <div>
      <h1 className="display-heading mb-2 text-center text-[32px]">{t('topicsQuestion')}</h1>
      <p className="mb-8 text-center text-sm text-muted" aria-live="polite">
        {picked.length === 0 ? t('topicsOptional') : t('topicsPicked', { count: picked.length })}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {sortTopics(topics, topicName, locale).map((topic) => {
          const on = picked.includes(topic.slug);
          return (
            <button
              key={topic.slug}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setPicked((list) =>
                  on ? list.filter((slug) => slug !== topic.slug) : [...list, topic.slug],
                )
              }
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                on ? 'border-accent text-accent' : 'border-line text-muted hover:text-ink'
              }`}
            >
              {topicName(topic)}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={finish}
        disabled={pending}
        className="mt-8 w-full rounded-lg bg-accent-fill py-2.5 font-medium text-on-accent disabled:opacity-50"
      >
        {pending ? t('saving') : t('continue')}
      </button>
    </div>
  );
}
