import type en from '../../messages/en.json';

import type { Locale } from './locales';

export type Messages = typeof en;

/** One language's messages, loaded only when needed. */
export async function loadMessages(locale: Locale): Promise<Messages> {
  return (await import(`../../messages/${locale}.json`)).default as Messages;
}
