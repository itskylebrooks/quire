'use client';

import { useEffect } from 'react';

// Shown when even the root layout fails, so there's no translation provider here: the few
// words it needs, in each interface language.
const TEXT = {
  en: ['Something went wrong', 'Nothing you wrote is lost. Try again in a moment.', 'Try again'],
  ru: [
    'Что-то пошло не так',
    'Всё, что вы написали, сохранено. Попробуйте ещё раз через минуту.',
    'Попробовать снова',
  ],
  de: [
    'Etwas ist schiefgelaufen',
    'Nichts, was du geschrieben hast, ist verloren. Versuch es gleich noch einmal.',
    'Erneut versuchen',
  ],
  fr: [
    'Un problème est survenu',
    'Rien de ce que vous avez écrit n’est perdu. Réessayez dans un instant.',
    'Réessayer',
  ],
  it: [
    'Qualcosa è andato storto',
    'Niente di quello che hai scritto è andato perso. Riprova tra un momento.',
    'Riprova',
  ],
  es: [
    'Algo salió mal',
    'No se ha perdido nada de lo que escribiste. Inténtalo de nuevo en un momento.',
    'Reintentar',
  ],
} as const;

function language(): keyof typeof TEXT {
  if (typeof document === 'undefined') return 'en';
  const chosen = /(?:^|; )quire-locale=([a-z]{2})/.exec(document.cookie)?.[1];
  const browser = navigator.language.slice(0, 2);
  for (const code of [chosen, browser]) if (code && code in TEXT) return code as keyof typeof TEXT;
  return 'en';
}

/** The last-resort error page: reports the crash, offers a reload. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    // Loaded here, not at the top: Sentry is a third of a megabyte, kept out of every page's
    // code (instrumentation-client.ts). Without a DSN this is a no-op.
    void import('@sentry/nextjs').then((Sentry) => Sentry.captureException(error));
  }, [error]);
  const [title, text, retry] = TEXT[language()];
  return (
    <html>
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'system-ui, sans-serif',
          textAlign: 'center',
          padding: 16,
        }}
      >
        <main>
          <h1 style={{ fontSize: 32, margin: 0 }}>{title}</h1>
          <p style={{ color: '#6b6b6b' }}>{text}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 16,
              border: 0,
              borderRadius: 8,
              padding: '10px 18px',
              // Oxblood, as in globals.css (whose tokens may not have loaded when this shows).
              background: '#6e2a33',
              color: 'white',
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            {retry}
          </button>
        </main>
      </body>
    </html>
  );
}
