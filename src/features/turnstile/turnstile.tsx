'use client';

import { useEffect, useRef } from 'react';

/** Cloudflare's widget script. Loaded once, on the first page that needs it. */
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Widget = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: 'auto';
      size: 'flexible';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: Widget;
  }
}

/** The public key the widget is rendered with; nothing is rendered without one. */
export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

let loading: Promise<Widget> | null = null;
function loadTurnstile(): Promise<Widget> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error()));
    script.onerror = () => {
      loading = null;
      reject(new Error('Turnstile failed to load'));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Cloudflare's bot check (Turnstile) for a form that makes Quire send an email to any address.
 * Most people see nothing: the widget decides from how the page was loaded and used; a doubtful
 * case gets one box to tick. The form gets a token to send along (`onToken`), null while there is
 * none; tokens are good once, so `nonce` changes to get a fresh one after a submit.
 */
export function Turnstile({
  action,
  nonce,
  onToken,
}: {
  action: string;
  nonce: number;
  onToken: (token: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tell = useRef(onToken);
  tell.current = onToken;
  const siteKey = turnstileSiteKey();

  useEffect(() => {
    const container = box.current;
    if (!siteKey || !container) return;
    let id: string | null = null;
    let gone = false;
    loadTurnstile()
      .then((turnstile) => {
        if (gone) return;
        id = turnstile.render(container, {
          sitekey: siteKey,
          action,
          theme: 'auto',
          // As wide as the form, so it lines up with the fields and the button (300px at least).
          size: 'flexible',
          callback: (token) => tell.current(token),
          'expired-callback': () => tell.current(null),
          'error-callback': () => tell.current(null),
        });
      })
      .catch(() => tell.current(null));
    return () => {
      gone = true;
      tell.current(null);
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, action, nonce]);

  if (!siteKey) return null;
  return <div ref={box} className="min-h-[65px]" />;
}
