'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, useTransition } from 'react';

import { removePushSubscription, savePushSubscription, sendTestPush } from './actions';

type Support = 'checking' | 'ready' | 'install-first' | 'unsupported';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** VAPID keys are base64url; the push manager wants bytes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Install Quire as an app (where the browser allows it). */
export function InstallApp() {
  const t = useTranslations('Push');
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [state, setState] = useState<'unknown' | 'installed' | 'ios' | 'other'>('unknown');

  useEffect(() => {
    setState(isInstalled() ? 'installed' : isIos() ? 'ios' : 'other');
    const onPrompt = (event: Event) => {
      event.preventDefault(); // Offer it from our button instead of the browser's banner.
      setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => setState('installed');
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return (
    <div>
      {state === 'installed' ? (
        <p className="text-sm text-muted">{t('installed')}</p>
      ) : prompt ? (
        <>
          <p className="text-sm text-muted">{t('installText')}</p>
          <button
            type="button"
            onClick={async () => {
              await prompt.prompt();
              const { outcome } = await prompt.userChoice;
              if (outcome === 'accepted') setState('installed');
              setPrompt(null);
            }}
            className="mt-2 rounded-lg border border-line px-4 py-2 text-sm font-medium hover:border-ink/70"
          >
            {t('install')}
          </button>
        </>
      ) : state === 'ios' ? (
        <p className="text-sm text-muted">{t('installIos')}</p>
      ) : (
        <p className="text-sm text-muted">{t('installMenu')}</p>
      )}
    </div>
  );
}

/**
 * Push on this browser: whether it can, whether it's on, and switching it. What gets pushed is
 * chosen per account (the Push column in Settings → Notifications).
 */
function usePushDevice(publicKey: string | null) {
  const t = useTranslations('Push');
  const [support, setSupport] = useState<Support>('checking');
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const registration = useCallback(async () => {
    return navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => navigator.serviceWorker.ready);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('Notification' in window)) {
      setSupport(isIos() && !isInstalled() ? 'install-first' : 'unsupported');
      return;
    }
    if (!('PushManager' in window)) {
      setSupport(isIos() && !isInstalled() ? 'install-first' : 'unsupported');
      return;
    }
    setSupport('ready');
    setPermission(Notification.permission);
    void registration()
      .then((reg) => reg.pushManager.getSubscription())
      .then((existing) => {
        setSubscription(existing);
        // Keep the server in step with this browser (it may have changed accounts).
        if (existing) void savePushSubscription(existing.toJSON());
      })
      .catch(() => undefined);
  }, [registration]);

  const turnOn = () =>
    startTransition(async () => {
      setMessage(null);
      if (!publicKey) return;
      const granted = await Notification.requestPermission();
      setPermission(granted);
      if (granted !== 'granted') return;
      try {
        const reg = await registration();
        const created = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        });
        const result = await savePushSubscription(created.toJSON());
        if (!result.ok) {
          await created.unsubscribe();
          setMessage({ ok: false, text: result.error });
          return;
        }
        setSubscription(created);
      } catch {
        setMessage({ ok: false, text: t('browserFailed') });
      }
    });

  const turnOff = () =>
    startTransition(async () => {
      setMessage(null);
      if (!subscription) return;
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe().catch(() => undefined);
      await removePushSubscription(endpoint);
      setSubscription(null);
    });

  const sendTest = () =>
    startTransition(async () => {
      if (!subscription) return;
      const result = await sendTestPush(subscription.endpoint);
      setMessage(result.ok ? { ok: true, text: t('testSent') } : { ok: false, text: result.error });
    });

  return {
    support,
    permission,
    on: subscription !== null,
    pending,
    message,
    turnOn,
    turnOff,
    sendTest,
  };
}

/** The switch for push on this device, with what it means right now. */
export function PushDeviceSwitch({ publicKey }: { publicKey: string | null }) {
  const t = useTranslations('Push');
  const device = usePushDevice(publicKey);
  const { support, permission, on, pending, message } = device;

  let status: string | null = null;
  if (!publicKey) status = t('notConfigured');
  else if (support === 'install-first') status = t('installFirst');
  else if (support === 'unsupported') status = t('unsupported');
  else if (permission === 'denied') status = t('blocked');
  else if (support === 'ready') status = on ? t('on') : t('off');
  const usable = !!publicKey && support === 'ready' && permission !== 'denied';

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">{t('onThisDevice')}</p>
          {status && <p className="text-sm text-muted">{status}</p>}
        </div>
        {usable && (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={t('onThisDevice')}
            disabled={pending}
            onClick={on ? device.turnOff : device.turnOn}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-accent' : 'bg-line'}`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0'}`}
            />
          </button>
        )}
      </div>
      {on && (
        <button
          type="button"
          disabled={pending}
          onClick={device.sendTest}
          className="mt-3 rounded-lg border border-line px-3 py-1.5 text-sm hover:border-ink/70 disabled:opacity-60"
        >
          {t('sendTest')}
        </button>
      )}
      {message && (
        <p
          role="status"
          className={`motion-reveal mt-2 text-sm ${message.ok ? 'text-muted' : 'text-red-500'}`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
