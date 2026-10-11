'use client';

import { BellRing } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';

import { PUSH_SHOWN_KEY } from '@features/pwa/install';

import { usePushDevice } from './device-settings';

/** Remembers, on this device, that it was asked (either answer). */
const ASKED_KEY = 'quire-push-asked';

const asked = () => {
  try {
    return localStorage.getItem(ASKED_KEY) !== null;
  } catch {
    return true; // No storage: don't ask on every page.
  }
};
const remember = (answer: 'yes' | 'later') => {
  try {
    localStorage.setItem(ASKED_KEY, answer);
  } catch {
    // Nothing to keep it in; it may ask again.
  }
};

/**
 * Once per device, soon after signing in: would they like push notifications here? Quire asks in
 * its own words first, and only "Turn on" makes the browser ask (browsers only allow that after a
 * click). Not where push can't work (no keys, an iPhone outside the installed app, an older
 * browser), once the browser has an answer, while writing or choosing a handle, or for automated
 * browsers. Settings → Notifications has the switch for later.
 */
export function PushAsk({ publicKey }: { publicKey: string | null }) {
  // Settled on the first visit: once asked (or where it can never be), nothing more runs.
  const [eligible, setEligible] = useState(false);
  useEffect(() => {
    setEligible(
      !!publicKey &&
        !asked() &&
        !navigator.webdriver &&
        'Notification' in window &&
        Notification.permission === 'default',
    );
  }, [publicKey]);
  return eligible ? <Ask publicKey={publicKey} /> : null;
}

function Ask({ publicKey }: { publicKey: string | null }) {
  const t = useTranslations('Push');
  const pathname = usePathname();
  const device = usePushDevice(publicKey);
  const titleId = useId();
  const [visible, setVisible] = useState(false);

  const wanted =
    device.support === 'ready' && device.checked && device.permission === 'default' && !device.on;
  const quietHere = pathname.startsWith('/write') || pathname.startsWith('/welcome');

  // A moment after the page settles, not the instant it loads.
  useEffect(() => {
    if (!wanted || quietHere || asked()) return;
    const timer = setTimeout(() => {
      setVisible(true);
      // The install card stays away on this visit (features/pwa/install.tsx).
      try {
        sessionStorage.setItem(PUSH_SHOWN_KEY, '1');
      } catch {
        // Nowhere to note it.
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [wanted, quietHere]);

  if (!visible || quietHere) return null;
  const close = (answer: 'yes' | 'later') => {
    remember(answer);
    setVisible(false);
  };
  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      className="motion-reveal fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border border-line bg-canvas p-5 shadow-[var(--shadow-float)] min-[1025px]:inset-x-auto min-[1025px]:bottom-6 min-[1025px]:right-6 min-[1025px]:w-[360px]"
    >
      <div className="flex gap-3">
        <BellRing size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
        <div>
          <p id={titleId} className="font-semibold">
            {t('askTitle')}
          </p>
          <p className="mt-1 text-sm text-muted">{t('askText')}</p>
        </div>
      </div>
      {/* Two equal halves: neither answer is tucked away in a corner. */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => close('later')}
          className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-ink/70"
        >
          {t('askNo')}
        </button>
        <button
          type="button"
          disabled={device.pending}
          onClick={() => {
            close('yes');
            device.turnOn();
          }}
          className="rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-medium text-on-accent disabled:opacity-60"
        >
          {t('askYes')}
        </button>
      </div>
    </div>
  );
}
