'use client';

import { Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';

import { subscribeByEmail } from './subscribe-actions';

/** On a blog, for readers without an account: new posts by email, confirmed from the inbox. */
export function SubscribeBox({ authorId }: { authorId: string }) {
  const t = useTranslations('Subscribe');
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="mt-6 rounded-xl border border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await subscribeByEmail({ authorId, email });
          setState(result.ok ? { ok: true, text: t('sent') } : { ok: false, text: result.error });
          if (result.ok) setEmail('');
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
          disabled={pending}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {t('button')}
        </button>
      </div>
      {state && (
        <p
          role="status"
          className={`motion-reveal mt-2 text-[13px] ${state.ok ? 'text-muted' : 'text-red-500'}`}
        >
          {state.text}
        </p>
      )}
    </form>
  );
}
