'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';

import { HANDLE_STATUS_ERROR, type HandleStatus } from '@features/profiles/handle';
import { sortTopics, type Topic, useTopicName } from '@features/topics/types';

import { checkHandle, chooseHandle } from './actions';

export function WelcomeForm({
  next,
  initialName,
  topics,
}: {
  next: string;
  initialName: string;
  topics: Topic[];
}) {
  const t = useTranslations('Welcome');
  const tErr = useTranslations('Errors');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState(initialName);
  const [picked, setPicked] = useState<string[]>([]);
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
    const timer = setTimeout(async () => {
      const result = await checkHandle(typed);
      if (current) setStatus(result);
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
      const result = await chooseHandle({ handle: typed, displayName, topics: picked }, next);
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

  return (
    <form onSubmit={submit} className="space-y-5">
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
                ? 'text-red-500'
                : 'text-muted'
          }`}
        >
          {hint}
        </span>
      </label>
      <label className="block">
        <span className="text-sm font-medium">{t('name')}</span>{' '}
        <span className="text-sm text-muted">{t('optional')}</span>
        <input
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          maxLength={80}
          autoComplete="name"
          placeholder={t('namePlaceholder')}
          className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2.5 outline-none focus:border-accent"
        />
      </label>
      {topics.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">
            {t('topicsQuestion')} <span className="text-muted">{t('optional')}</span>
          </legend>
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
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || status !== 'available'}
        className="w-full rounded-lg bg-accent py-2.5 font-medium text-white disabled:opacity-50"
      >
        {pending ? t('saving') : t('continue')}
      </button>
      <p className="text-center text-sm">
        <Link href={next} className="text-muted hover:text-ink">
          {t('skip')}
        </Link>
      </p>
    </form>
  );
}
