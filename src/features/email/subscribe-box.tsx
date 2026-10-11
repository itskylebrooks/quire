'use client';

import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { Turnstile, turnstileSiteKey } from '@features/turnstile/turnstile';

import { subscribeByEmail } from './subscribe-actions';

/**
 * On a blog, for readers without an account: new posts by email, confirmed from the inbox. With
 * a Turnstile key set, the bot check sits under the address and the button waits for it.
 */
export function SubscribeBox({ authorId }: { authorId: string }) {
  const t = useTranslations('Subscribe');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  // Counts submits: each one needs a fresh token, so the widget is rendered again.
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const checked = !turnstileSiteKey() || token !== null;
  return (
    <form
      className="mt-6 rounded-xl border border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await subscribeByEmail({ authorId, email, token });
          setState(result.ok ? { ok: true, text: t('sent') } : { ok: false, text: result.error });
          if (result.ok) setEmail('');
          setAttempt((n) => n + 1);
        });
      }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Mail size={15} aria-hidden /> {t('title')}
      </p>
      <p className="mt-1 text-[13px] text-muted">{t('text')}</p>
      <div className="mt-3 flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t('placeholder')}
          aria-label={t('placeholder')}
          autoComplete="email"
          className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={pending || !checked}
          className="rounded-lg bg-accent-fill px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-60"
        >
          {t('button')}
        </button>
      </div>
      <Turnstile action="subscribe" nonce={attempt} onToken={setToken} />
      {state && (
        <p
          role="status"
          className={`motion-reveal mt-2 text-[13px] ${state.ok ? 'text-muted' : 'text-danger error-mark'}`}
        >
          {state.text}
        </p>
      )}
    </form>
  );
}
