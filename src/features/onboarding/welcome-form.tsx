'use client';

import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState, useTransition } from 'react';

import { signOut } from '@features/auth/actions';
import { HANDLE_STATUS_ERROR, type HandleStatus } from '@features/profiles/handle';
import { sortTopics, type Topic, useTopicName } from '@features/topics/types';
import { OnOff } from '@shared/ui/on-off';

import { checkHandle, chooseHandle } from './actions';

/** A link to a legal page that opens beside the form, so the step isn't lost. */
const legalLink = (href: string) =>
  function LegalLink(chunks: ReactNode) {
    return (
      <Link href={href} target="_blank" rel="noopener" className="underline hover:text-ink">
        {chunks}
      </Link>
    );
  };

export function WelcomeForm({
  next,
  initialName,
  topics,
  inviter,
}: {
  next: string;
  initialName: string;
  topics: Topic[];
  /** Who invited them (by name), when they came through an invite link. */
  inviter: string | null;
}) {
  const t = useTranslations('Welcome');
  const tErr = useTranslations('Errors');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState(initialName);
  const [picked, setPicked] = useState<string[]>([]);
  const [searchable, setSearchable] = useState(true);
  const [adult, setAdult] = useState(false);
  const [status, setStatus] = useState<HandleStatus | 'checking' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const topicName = useTopicName();
  const locale = useLocale();
  const typed = handle.trim().toLowerCase().replace(/^@/, '');

  // Check availability as they type, debounced; stale answers are ignored.
  useEffect(() => {
    if (!typed) {
      setStatus(null);
      return;
    }
    setStatus('checking');
    let current = true;
    const timer = setTimeout(() => {
      checkHandle(typed).then(
        (result) => current && setStatus(result),
        () => current && setStatus(null),
      );
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      // On success the action moves on to `next`.
      const result = await chooseHandle(
        { handle: typed, displayName, topics: picked, searchable, ageConfirmed: adult },
        next,
      );
      if (result && !result.ok) setError(result.error);
    });
  };

  const hint =
    status === 'checking'
      ? t('checking')
      : status === 'available'
        ? t('available', { handle: typed })
        : status
          ? tErr(HANDLE_STATUS_ERROR[status])
          : t('handleHint');

  // Nothing in Quire opens until this is done: a handle, a name and the age; topics are optional.
  const ready = status === 'available' && displayName.trim().length > 0 && adult;

  return (
    <form onSubmit={submit} className="space-y-6">
      <label className="block">
        <span className="text-sm font-medium">{t('handle')}</span>
        <div className="mt-1 flex items-center rounded-lg border border-line px-3 focus-within:border-accent">
          <span className="text-sm text-muted">quire.blog/@</span>
          <input
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={33}
            aria-describedby="handle-hint"
            className="w-full bg-transparent py-2.5 outline-none"
          />
        </div>
        <span
          id="handle-hint"
          aria-live="polite"
          className={`mt-1.5 block text-xs ${
            status === 'available'
              ? 'text-green-600'
              : status && status !== 'checking'
                ? 'text-danger error-mark'
                : 'text-muted'
          }`}
        >
          {hint}
        </span>
      </label>
      <label className="block">
        <span className="text-sm font-medium">{t('name')}</span>
        <input
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          required
          maxLength={80}
          autoComplete="name"
          placeholder={t('namePlaceholder')}
          className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2.5 outline-none focus:border-accent"
        />
      </label>
      {topics.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">{t('topicsQuestion')}</legend>
          <p className="mt-0.5 text-xs text-muted" aria-live="polite">
            {picked.length === 0
              ? t('topicsOptional')
              : t('topicsPicked', { count: picked.length })}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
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
        </fieldset>
      )}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium">{t('searchable')}</span>
          <OnOff checked={searchable} onChange={setSearchable} label={t('searchable')} />
        </div>
        <p className="text-xs text-muted">{t('searchableNote')}</p>
      </div>
      {/*
        The Terms' minimum age and the Terms themselves, in one active step; the database won't
        let the handle go through without either, and records which version was accepted.
      */}
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={adult}
          onChange={(event) => setAdult(event.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent-fill"
        />
        <span>
          {t.rich('ageConfirm', {
            age: 16,
            terms: legalLink('/terms'),
            rules: legalLink('/rules'),
          })}
        </span>
      </label>
      <p className="text-xs text-muted">
        {t.rich('privacyNote', { privacy: legalLink('/privacy') })}
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger error-mark">
          {error}
        </p>
      )}
      {inviter && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <UserPlus size={16} aria-hidden className="shrink-0 text-accent" />
          {t('invitedBy', { name: inviter })}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !ready}
        className="w-full rounded-lg bg-accent-fill py-2.5 font-medium text-on-accent disabled:opacity-50"
      >
        {pending ? t('saving') : t('continue')}
      </button>
      {/* The only way out of this step without finishing it. */}
      <p className="text-center text-sm">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            window.location.assign('/');
          }}
          className="text-muted hover:text-ink"
        >
          {t('signOut')}
        </button>
      </p>
    </form>
  );
}
