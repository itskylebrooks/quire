'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

import { INVITE_ONLY } from '@features/legal/operator';
import { Turnstile, turnstileSiteKey } from '@features/turnstile/turnstile';
import { createSupabaseBrowserClient } from '@shared/lib/supabase/browser';

import { prepareSignIn } from './actions';
import type { AuthProvider } from './providers';

/** What Supabase answers when an address has no account and sign-ups are closed. */
const NO_ACCOUNT = new Set(['otp_disabled', 'signup_disabled']);

type Step = { kind: 'email' } | { kind: 'code'; email: string };

/** `next` is where to go after signing in, already checked by safeNextPath. */
export function SignInForm({ next, providers }: { next: string; providers: AuthProvider[] }) {
  const t = useTranslations('SignIn');
  const tErrors = useTranslations('Errors');
  const locale = useLocale();
  const router = useRouter();
  const [supabase] = useState(createSupabaseBrowserClient);
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The bot check (when Supabase is set to ask for it): a token per attempt to send a code.
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const checked = !turnstileSiteKey() || token !== null;

  if (!supabase) {
    return (
      <p className="text-center text-sm text-muted">
        {t.rich('needsSupabase', { code: (chunks) => <code>{chunks}</code> })}
      </p>
    );
  }

  const continueWith = async (provider: AuthProvider) => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    // On success the browser is already leaving for the provider.
    if (error) {
      setError(t('sendFailed'));
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('value') ?? '').trim();
    setBusy(true);
    setError(null);

    if (step.kind === 'email') {
      // While Quire is invite-only, an invited person's account is made first; Supabase makes
      // none itself, and refuses a code to an address without one.
      const allowed = await prepareSignIn(value, locale);
      if (!allowed.ok) {
        setError(allowed.error);
        setBusy(false);
        return;
      }
      // The language goes with a new account, so its first emails are already in it.
      const { error } = await supabase.auth.signInWithOtp({
        email: value,
        options: {
          shouldCreateUser: !INVITE_ONLY,
          data: { locale },
          captchaToken: token ?? undefined,
        },
      });
      setAttempt((n) => n + 1);
      if (error) {
        setError(
          error.status === 429
            ? t('tooMany')
            : INVITE_ONLY && NO_ACCOUNT.has(error.code ?? '')
              ? tErrors('inviteOnly')
              : t('sendFailed'),
        );
      } else setStep({ kind: 'code', email: value });
    } else {
      const { error } = await supabase.auth.verifyOtp({
        email: step.email,
        token: value,
        type: 'email',
      });
      if (error) setError(error.status === 429 ? t('tooMany') : t('wrongCode'));
      else {
        // New accounts pick a handle first; everyone else passes straight through.
        router.replace(`/welcome?next=${encodeURIComponent(next)}`);
        router.refresh();
      }
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {step.kind === 'email' && providers.length > 0 && (
        <>
          {providers.map((provider) => (
            <button
              key={provider}
              type="button"
              disabled={busy}
              onClick={() => void continueWith(provider)}
              className="rounded-lg border border-line py-2.5 font-medium transition-colors hover:bg-line/50 disabled:opacity-60"
            >
              {t('continueWith', { provider: provider === 'google' ? 'Google' : 'Apple' })}
            </button>
          ))}
          <p className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
            {t('orEmail')}
          </p>
        </>
      )}
      {step.kind === 'code' && (
        <p className="text-center text-sm text-muted">{t('codeSent', { email: step.email })}</p>
      )}
      <input
        key={step.kind}
        name="value"
        type={step.kind === 'email' ? 'email' : 'text'}
        inputMode={step.kind === 'code' ? 'numeric' : undefined}
        autoComplete={step.kind === 'email' ? 'email' : 'one-time-code'}
        placeholder={step.kind === 'email' ? t('email') : t('code')}
        required
        autoFocus
        className="rounded-lg border border-line bg-transparent px-4 py-2.5 outline-none focus:border-accent"
      />
      {step.kind === 'email' && <Turnstile action="login" nonce={attempt} onToken={setToken} />}
      <button
        type="submit"
        disabled={busy || (step.kind === 'email' && !checked)}
        className="rounded-lg bg-accent-fill py-2.5 font-medium text-on-accent disabled:opacity-60"
      >
        {step.kind === 'email' ? t('sendCode') : t('signIn')}
      </button>
      {error && <p className="text-center text-sm text-danger error-mark">{error}</p>}
    </form>
  );
}
