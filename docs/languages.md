# Languages

The interface, server error messages, browser notifications and emails come in English,
Russian, German, French, Italian and Spanish. Posts are shown in whatever language they were
written in.

## Which language someone sees

1. Their choice (Settings → Appearance → Language, saved in the `quire-locale` cookie and the account).
2. Otherwise, the best match for their browser's `Accept-Language`.
3. Otherwise, English.

Signed in, a choice is also saved to the account (`account_settings.locale`). On a browser
that hasn't chosen yet, the middleware applies the account's language, or saves the browser's
language to the account if it never had one, so emails and pushes match what the person reads.

## How it's built

- [next-intl](https://next-intl.dev) without locale routes: URLs are the same in every language
  (blogs live at `/@handle`), and `src/i18n/request.ts` picks the language per request.
- Messages live in `messages/<locale>.json`, one namespace per area (`Editor`, `Settings`,
  `Errors`…), in ICU format: `{count, plural, one {# view} other {# views}}`, and tags for
  markup: `<b>{count}</b> following`.
- Components use `useTranslations('Namespace')` (or `getTranslations` in async server
  components). Dates and numbers go through `useFormatter`, or `formatPostDate(date, locale)`
  for bylines.
- Server actions return errors in the reader's language through `fail('key')` and friends
  (`src/i18n/fail.ts`); validation schemas carry `Errors` keys as their messages.
- Emails and pushes are written outside any request, in the recipient's language, with
  `translatorFor(locale, namespace)` (`src/i18n/translator.ts`).
- Topic names are translated by slug (`Topics.names`); the database keeps the English ones.
- Sign-in codes are sent by Supabase Auth, from `supabase/templates/sign-in-code.html`, which
  branches on the account's `locale` user metadata (set at sign-up and whenever the language
  changes). Locally `supabase/config.toml` loads it; on a hosted project, paste the template and
  the subject from `config.toml` into the dashboard (Authentication → Emails → Magic link and
  Confirm signup).
- The RSS feed stays in English: it's cached publicly, so it can't vary by reader.

## Adding or changing text

1. Add the English message to `messages/en.json`; TypeScript then checks every key used in
   code.
2. Add the same key to the other five files. `pnpm test` fails if any language is missing a
   key, uses different placeholders or tags than English, or has a message that doesn't format.

## Adding a language

Add its code to `LOCALES` and its own name to `LOCALE_NAMES` in `src/i18n/locales.ts`, add
`messages/<code>.json`, add it to the check in `account_settings.locale` (a migration), and
add it to `tests/i18n.test.ts`. Russian-style plurals need `one`, `few`, `many` and `other`.
