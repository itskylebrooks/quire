import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

import { LOCALE_COOKIE, isLocale, negotiateLocale } from './locales';
import { loadMessages } from './messages';

/** The language for this request: the reader's choice, else what their browser asks for. */
export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const chosen = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(chosen) ? chosen : negotiateLocale(headerStore.get('accept-language'));
  return { locale, messages: await loadMessages(locale), timeZone: 'UTC' };
});
