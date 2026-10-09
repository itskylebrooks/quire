import 'server-only';

import { createTranslator } from 'next-intl';

import { DEFAULT_LOCALE, type Locale, isLocale } from './locales';
import { type Messages, loadMessages } from './messages';

const cache = new Map<Locale, Messages>();

/** Messages for work done outside a request, in someone's own language (emails, pushes). */
export async function messagesFor(locale: string | null | undefined) {
  const code: Locale = isLocale(locale) ? locale : DEFAULT_LOCALE;
  if (!cache.has(code)) cache.set(code, await loadMessages(code));
  return { locale: code, messages: cache.get(code)! };
}

/** A translator for one namespace, in someone's own language. */
export async function translatorFor<N extends keyof Messages>(
  locale: string | null | undefined,
  namespace: N,
) {
  return createTranslator({ ...(await messagesFor(locale)), namespace });
}
