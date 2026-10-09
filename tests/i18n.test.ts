import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { pushMessage } from '@features/push/message';
import { LOCALES, type Locale, negotiateLocale } from '@i18n/locales';
import { formatPostDate } from '@shared/lib/format-date';

import de from '../messages/de.json';
import en from '../messages/en.json';
import es from '../messages/es.json';
import fr from '../messages/fr.json';
import it_ from '../messages/it.json';
import ru from '../messages/ru.json';

const CATALOGS = { en, ru, de, fr, it: it_, es } as const;

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === 'string'
        ? [[`${prefix}${key}`, value]]
        : Object.entries(flatten(value, `${prefix}${key}.`)),
    ),
  );

const english = flatten(en);
/** Placeholders ({name}, {count, plural, …}) and tags (<b>…</b>) a message uses. */
const argsOf = (message: string) =>
  [...new Set([...message.matchAll(/\{(\w+)(?=[,}])/g)].map((match) => match[1]))].sort();
const tagsOf = (message: string) =>
  [...new Set([...message.matchAll(/<\/?(\w+)>/g)].map((match) => match[1]))].sort();

describe('message catalogs', () => {
  it('cover every language', () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([...LOCALES].sort());
  });

  for (const [locale, catalog] of Object.entries(CATALOGS) as Array<[Locale, typeof en]>) {
    const messages = flatten(catalog as Tree);

    it(`${locale}: has exactly the English keys`, () => {
      expect(Object.keys(messages).sort()).toEqual(Object.keys(english).sort());
    });

    it(`${locale}: uses the same placeholders and tags as English`, () => {
      for (const [key, message] of Object.entries(messages)) {
        expect(argsOf(message), key).toEqual(argsOf(english[key]!));
        expect(tagsOf(message), key).toEqual(tagsOf(english[key]!));
      }
    });

    it(`${locale}: every message formats`, () => {
      const errors: string[] = [];
      const t = createTranslator({
        locale,
        messages: catalog,
        timeZone: 'UTC',
        onError: (error) => errors.push(error.message),
      });
      for (const [key, message] of Object.entries(messages)) {
        const values: Record<string, unknown> = {};
        // Dates where a message formats one ({date, date, long}), numbers everywhere else.
        for (const arg of argsOf(message)) {
          values[arg] = new RegExp(`\\{${arg}, date`).test(message) ? new Date(0) : 2;
        }
        for (const tag of tagsOf(message)) values[tag] = (chunks: string) => chunks;
        const text = (t.markup as (key: string, values: object) => string)(key, values);
        expect(text, key).not.toBe(key);
      }
      expect(errors).toEqual([]);
    });
  }
});

describe('negotiateLocale', () => {
  it('picks the best supported language from Accept-Language', () => {
    expect(negotiateLocale('ru-RU,ru;q=0.9,en-US;q=0.8')).toBe('ru');
    expect(negotiateLocale('pt-BR,pt;q=0.9,es;q=0.8,en;q=0.5')).toBe('es');
    expect(negotiateLocale('en;q=0.2, de;q=0.9')).toBe('de');
    expect(negotiateLocale('ja,zh')).toBe('en');
    expect(negotiateLocale('')).toBe('en');
    expect(negotiateLocale(null)).toBe('en');
    expect(negotiateLocale('fr;q=0, it')).toBe('it');
  });
});

describe('dates in other languages', () => {
  const now = new Date(Date.UTC(2026, 9, 6, 12));
  it('use the reader’s language', () => {
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 6, 1)), { locale: 'ru', now })).toBe(
      'Сегодня',
    );
    expect(formatPostDate(new Date(Date.UTC(2026, 9, 5, 1)), { locale: 'de', now })).toBe(
      'Gestern',
    );
    expect(formatPostDate(new Date(Date.UTC(2026, 8, 1, 12)), { locale: 'fr', now })).toBe(
      '1 septembre 2026',
    );
  });
});

describe('pushes in other languages', () => {
  it('speak the recipient’s language', () => {
    const t = createTranslator({ locale: 'ru', messages: ru, namespace: 'PushMessages' });
    const message = pushMessage(
      {
        kind: 'comment',
        actor: { handle: 'tomas', displayName: 'Tomás' },
        post: { slug: 'river', title: 'Река', authorHandle: 'mira' },
        commentId: 7,
        emoji: null,
        postId: 'p',
      },
      t as unknown as Parameters<typeof pushMessage>[1],
    );
    expect(message).toEqual({
      title: 'Tomás',
      body: 'прокомментировал(а) «Река»',
      url: '/@mira/river#c_7',
      tag: 'comment:7',
    });
  });
});
