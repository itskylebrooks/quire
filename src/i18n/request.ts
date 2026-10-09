import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';

import { LOCALE_COOKIE, isLocale, negotiateLocale } from './locales';
import { loadMessages } from './messages';
import { TIME_ZONE_COOKIE, pickTimeZone } from './time-zone';

/**
 * The language for this request (the reader's choice, else what their browser asks for), and the
 * time zone dates are shown in (theirs; see time-zone.ts).
 */
export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const chosen = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(chosen) ? chosen : negotiateLocale(headerStore.get('accept-language'));
  const timeZone = pickTimeZone(
    cookieStore.get(TIME_ZONE_COOKIE)?.value,
    headerStore.get('x-vercel-ip-timezone'),
  );
  return { locale, messages: await loadMessages(locale), timeZone };
});
