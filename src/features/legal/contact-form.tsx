'use client';

import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { Turnstile, turnstileSiteKey } from '@features/turnstile/turnstile';

import { sendContactMessage } from './contact';

const field =
  'mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2 text-[15px] outline-none focus:border-ink/60';

/** Name, email, message; the bot check where it's set up; a hidden field scripts fall for. */
export function ContactForm({ email }: { email: string }) {
  const t = useTranslations('Contact');
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();
  const checked = !turnstileSiteKey() || token !== null;

  if (sent) {
    return (
      <div role="status" className="rounded-xl border border-line px-5 py-4">
        <p className="font-semibold">{t('sentTitle')}</p>
        <p className="mt-1 text-sm text-muted">{t('sentText', { email })}</p>
      </div>
    );
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await sendContactMessage({
        name,
        email: from,
        message,
        website,
        turnstileToken: token,
      });
      if (result.ok) setSent(true);
      else {
        setError(result.error);
        setAttempt((n) => n + 1);
        setToken(null);
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm">
        <span className="font-medium">{t('name')}</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          maxLength={120}
          required
          className={field}
        />
      </label>
      <label className="block text-sm">
        <span className="font-medium">{t('email')}</span>
        <input
          type="email"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          autoComplete="email"
          maxLength={254}
          required
          className={field}
        />
      </label>
      <label className="block text-sm">
        <span className="font-medium">{t('message')}</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          rows={6}
          maxLength={5000}
          required
          className={`${field} resize-y`}
        />
      </label>
      {/* Not for people: hidden from everyone and every assistive tool, filled only by scripts. */}
      <div aria-hidden className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden">
        <label>
          Website
          <input
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
      </div>
      <Turnstile action="contact" nonce={attempt} onToken={setToken} />
      {error && (
        <p role="alert" className="text-sm text-danger error-mark">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !checked}
        className="rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-canvas disabled:opacity-60"
      >
        {pending ? t('sending') : t('send')}
      </button>
    </form>
  );
}
