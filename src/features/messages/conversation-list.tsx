import { getLocale, getTimeZone, getTranslations } from 'next-intl/server';

import { Avatar } from '@features/profiles/avatar';
import { profileName } from '@features/profiles/types';
import { formatPostDate } from '@shared/lib/format-date';

import { ConversationLink } from './conversation-link';
import { type ConversationSummary } from './types';

const SNIPPET = 90;

/** The Messages list: a row per friend, the newest conversation first, unread ones marked. */
export async function ConversationList({ items }: { items: ConversationSummary[] }) {
  const [t, locale, timeZone] = await Promise.all([
    getTranslations('Messages'),
    getLocale(),
    getTimeZone(),
  ]);
  const now = new Date();
  const when = (at: string) => {
    const date = new Date(at);
    // Today: the time. Otherwise the day, as under posts.
    const sameDay =
      date.toLocaleDateString(locale, { timeZone }) ===
      now.toLocaleDateString(locale, { timeZone });
    return sameDay
      ? date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone })
      : formatPostDate(date, { locale, timeZone, now });
  };
  const snippet = (item: ConversationSummary) => {
    if (item.lastRemoved) return t('removed');
    const flat = item.lastBody.replace(/\s+/g, ' ').trim();
    const cut = flat.length > SNIPPET ? `${flat.slice(0, SNIPPET).trimEnd()}…` : flat;
    return item.lastMine ? t('you', { text: cut }) : cut;
  };

  return (
    <ol>
      {items.map((item) => (
        <li key={item.id}>
          <ConversationLink handle={item.other.handle}>
            <Avatar profile={item.other} size={48} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span
                  className={`truncate ${item.unread ? 'font-semibold group-aria-[current=page]:font-medium' : 'font-medium'}`}
                >
                  {profileName(item.other)}
                </span>
                <span className="ml-auto shrink-0 text-xs text-muted" suppressHydrationWarning>
                  {when(item.lastAt)}
                </span>
              </span>
              <span
                className={`block truncate text-sm ${item.unread ? 'text-ink group-aria-[current=page]:text-muted' : 'text-muted'} ${item.lastRemoved ? 'italic' : ''}`}
              >
                {snippet(item)}
              </span>
            </span>
            {item.unread && (
              <span
                aria-label={t('unread')}
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent group-aria-[current=page]:hidden"
              />
            )}
          </ConversationLink>
        </li>
      ))}
    </ol>
  );
}
