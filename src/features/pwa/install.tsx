'use client';

import { Download, Share, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';

import { Modal } from '@shared/ui/modal';

/**
 * Installing Quire as an app. Chrome, Edge and Android offer it through an event that fires once,
 * early: it's caught here as the page starts (listenForInstall, from the root layout) and kept
 * for a click. iPhones and Safari on a Mac have no button a site can press, so they get the
 * steps instead; elsewhere (Firefox on a computer) there's nothing to offer.
 */

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferred: InstallPrompt | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** Starts listening; call once, as early as the page runs. */
export function listenForInstall() {
  const onPrompt = (event: Event) => {
    event.preventDefault(); // Offered from Quire's own button, not the browser's banner.
    deferred = event as InstallPrompt;
    changed();
  };
  const onInstalled = () => {
    deferred = null;
    installedNow = true;
    changed();
  };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMacSafari = () =>
  /Macintosh/.test(navigator.userAgent) &&
  /Safari\//.test(navigator.userAgent) &&
  !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent);
export const isInstalled = () =>
  installedNow ||
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * How this browser installs Quire: `prompt` (its own dialog, on a click), `ios` or `mac` (steps
 * to follow), `installed`, or `none` (it can't, or the server render doesn't know yet).
 */
export type InstallWay = 'prompt' | 'ios' | 'mac' | 'installed' | 'none';

function currentWay(): InstallWay {
  if (isInstalled()) return 'installed';
  if (deferred) return 'prompt';
  if (isIos()) return 'ios';
  if (isMacSafari()) return 'mac';
  return 'none';
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useInstall() {
  const way = useSyncExternalStore(subscribe, currentWay, () => 'none' as InstallWay);
  /** The browser's own dialog, where there is one; true when they installed. */
  const install = async () => {
    const prompt = deferred;
    if (!prompt) return false;
    deferred = null;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    changed();
    return outcome === 'accepted';
  };
  return { way, install };
}

/** The steps, for browsers that install from their own menu. */
function Steps({ way }: { way: 'ios' | 'mac' }) {
  const t = useTranslations('Install');
  const steps = way === 'ios' ? [t('iosShare'), t('iosAdd')] : [t('macAdd')];
  return (
    <ol className="space-y-2 text-[15px]">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-line text-xs font-semibold">
            {index + 1}
          </span>
          <span className="pt-0.5">
            {step}
            {way === 'ios' && index === 0 && (
              <Share size={15} aria-hidden className="ml-1 inline align-[-2px] text-muted" />
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Settings: "Install Quire" at the end of the sections, not a page of its own. It opens the
 * browser's dialog, or shows the steps; it isn't there once installed, or where nothing can be
 * offered.
 */
export function InstallEntry({ className, iconClass }: { className: string; iconClass: string }) {
  const t = useTranslations('Install');
  const { way, install } = useInstall();
  const [steps, setSteps] = useState(false);
  const titleId = useId();
  if (way === 'installed' || way === 'none') return null;
  return (
    <li>
      <button
        type="button"
        onClick={() => (way === 'prompt' ? void install() : setSteps(true))}
        className={className}
      >
        <Download size={18} aria-hidden className={iconClass} />
        <span className="flex-1 text-left">{t('entry')}</span>
      </button>
      <Modal open={steps} onClose={() => setSteps(false)} labelledBy={titleId} className="max-w-sm">
        <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {way === 'ios' ? t('iosTitle') : t('macTitle')}
            </h2>
            <button
              type="button"
              onClick={() => setSteps(false)}
              aria-label={t('close')}
              className="-mr-1 text-muted hover:text-ink"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-4">{(way === 'ios' || way === 'mac') && <Steps way={way} />}</div>
        </div>
      </Modal>
    </li>
  );
}

/** Remembers, on this device, that the card was answered. */
const ASKED_KEY = 'quire-install-asked';
/** Visits (browser sessions) so far, on this device. */
const VISITS_KEY = 'quire-visits';
/** Set for this visit when the push card showed, so the two never come together. */
export const PUSH_SHOWN_KEY = 'quire-push-shown';
const FROM_VISIT = 3;

function read(storage: () => Storage, key: string) {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}
function write(storage: () => Storage, key: string, value: string) {
  try {
    storage().setItem(key, value);
  } catch {
    // Nowhere to keep it.
  }
}

/** Counts this visit once (a new browser session is a new visit), and returns the count. */
function countVisit(): number {
  const seen = read(() => sessionStorage, VISITS_KEY);
  const visits = Number(read(() => localStorage, VISITS_KEY) ?? 0) + (seen ? 0 : 1);
  if (!seen) {
    write(() => localStorage, VISITS_KEY, String(visits));
    write(() => sessionStorage, VISITS_KEY, '1');
  }
  return visits;
}

/**
 * On a phone, from the third visit, once: "Install Quire on this device?" Not now | Install.
 * Install opens the browser's dialog, or on an iPhone turns into the steps (push there works only
 * from the installed app, which is why the push card waits for it). Never on the visit the push
 * card showed, while writing or choosing a handle, once installed, or for automated browsers.
 */
export function InstallAsk() {
  const t = useTranslations('Install');
  const pathname = usePathname();
  const { way, install } = useInstall();
  const titleId = useId();
  const [eligible, setEligible] = useState(false);
  const [visible, setVisible] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    const visits = countVisit();
    setEligible(
      visits >= FROM_VISIT &&
        read(() => localStorage, ASKED_KEY) === null &&
        !navigator.webdriver &&
        window.matchMedia('(max-width: 1024px)').matches,
    );
  }, []);

  const quietHere = pathname.startsWith('/write') || pathname.startsWith('/welcome');
  const offered = way === 'prompt' || way === 'ios';
  useEffect(() => {
    if (!eligible || !offered || quietHere) return;
    const timer = setTimeout(() => {
      if (read(() => sessionStorage, PUSH_SHOWN_KEY) === null) setVisible(true);
    }, 2000);
    return () => clearTimeout(timer);
  }, [eligible, offered, quietHere]);

  if (!visible || quietHere) return null;
  const close = () => {
    write(() => localStorage, ASKED_KEY, '1');
    setVisible(false);
  };
  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      className="motion-reveal fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border border-line bg-canvas p-5 shadow-[var(--shadow-float)]"
    >
      <div className="flex gap-3">
        <Download size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p id={titleId} className="font-semibold">
            {showSteps ? t('iosTitle') : t('askTitle')}
          </p>
          {showSteps ? (
            <div className="mt-3">
              <Steps way="ios" />
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted">{t('askText')}</p>
          )}
        </div>
      </div>
      {showSteps ? (
        <button
          type="button"
          onClick={close}
          className="mt-4 w-full rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-ink/70"
        >
          {t('done')}
        </button>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={close}
            className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-ink/70"
          >
            {t('askNo')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (way === 'ios') {
                setShowSteps(true);
                return;
              }
              close();
              void install();
            }}
            className="rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-medium text-on-accent"
          >
            {t('askYes')}
          </button>
        </div>
      )}
    </div>
  );
}
