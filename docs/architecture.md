# Architecture

How the code is laid out and why, for someone opening it for the first time.
[spec.md](spec.md) says what Quire does and [decisions.md](decisions.md) why; this says where
things are.

## The shape

```text
src/app        Routes only: which page is at which address, who may open it, what it loads
src/features   Everything Quire does, one folder per feature
src/shared     What several features use: UI pieces (ui), helpers and Supabase clients (lib)
src/i18n       Which language a request is in, translators, translated errors
messages       The interface's words, one file per language
supabase       The database: migrations, its tests, local settings, the sign-in email
tests          Unit, API and browser tests (docs/testing.md)
scripts        Setup, sample content, icons
```

A page in `src/app` is thin: it checks who is asking, calls a feature's queries and renders
the feature's components. Anything worth testing or reusing lives in a feature. Imports use
`@features/…`, `@shared/…` and `@i18n/…`.

## Inside a feature

Not every feature has every file, but a file with one of these names always does the same job:

| File          | What                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `queries.ts`  | Reads. Server-only. Each takes the Supabase client it should read with, so the caller decides whose eyes it reads through.                       |
| `actions.ts`  | Server actions (`'use server'`): what the browser can ask the server to change. Each checks its arguments, since anyone can call one.            |
| `types.ts`    | The feature's shapes as pages use them (camelCase), apart from the database's rows (`shared/lib/supabase/database.types.ts`, generated).         |
| `*.tsx`       | Components, one per file, named for what they show. Client components say `'use client'`.                                                        |
| other `*.ts`  | Plain logic with no server or browser in it (`comment-text.ts`, `excerpt.ts`, `rules.ts`). This is what the unit tests in `tests/*.test.ts` pin. |
| `dispatch.ts` | In `email` and `push`: the sender a cron calls.                                                                                                  |

An action returns an `ActionResult` (`shared/lib/action-result.ts`): `{ ok: true, … }` or
`{ ok: false, error }` with the error already in the reader's language (`fail()` and friends in
`src/i18n/fail.ts`).

The features, by what they are about:

| About            | Features                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Writing          | `editor` (the block editor, the photo composer, the publish panel), `import`, `embeds`                          |
| Posts            | `posts` (the content model, cards, the renderer), `photos`, `media` (where photos are stored and who gets them) |
| Reading          | `feed` (the home feeds, post cards), `blog` (a person's page), `article` (a post's page: views, reads, sharing) |
| Finding          | `topics`, `search`, `rss`                                                                                       |
| People           | `profiles`, `social` (follows), `friends`, `invites`, `messages`                                                |
| Answering        | `comments`, `reactions`, `recommendations`, `saved` (Read later)                                                |
| Hearing about it | `notifications` (the bell), `email`, `push`, `pwa` (the installable app)                                        |
| Accounts         | `auth`, `turnstile` (the bot check), `onboarding`, `settings`, `account` (export, deletion)                     |
| Safety           | `moderation` (reports, blocks, the moderators' queue), `screening` (automatic link checks)                      |
| The frame        | `shell` (header, menus, the phone's bottom bar, theme), `about`, `legal`, `stats`                               |
| Across features  | `paging` (the "load more" actions of every paged list)                                                          |

## Words

The interface and the code don't always use the same word. Where they differ:

| In the interface       | In the code and the database                                                            |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Page ("My page")       | `blog`; its owner's `profile`                                                           |
| Recommend, recommended | `recommendations` in code; `reposts` and the `repost` notification kind in the database |
| Read later             | `saved`, `saved_posts`                                                                  |
| Friends post           | `audience: 'friends'`                                                                   |

And who is who: the **viewer** is whoever is signed in and looking (`getViewer`, `viewerId`;
null when signed out); a **reader** is the viewer on someone else's post; the **author** or
**writer** wrote the post; the **owner** is the viewer on their own page.

## A request, start to finish

1. **`src/middleware.ts`** runs first on every page: AI crawlers are refused, the content
   security policy gets this request's nonce, the session cookie is refreshed, the account's
   language applies on a browser that has none yet, and an account without a handle is sent to
   `/welcome`.
2. **Rewrites** (`next.config.mjs`) serve `/@handle/…` from `src/app/u/[handle]/…`, because
   Next.js reserves folders that start with `@`.
3. **The page** asks who is signed in (`getViewer`, cached for the request), a hidden feature
   answers 404 (`requireFeature`), and the feature's queries load what it shows.
4. **Changes** go through server actions; lists that load more as you scroll go through
   `features/paging/actions.ts` with a cursor (`shared/lib/cursor.ts`, `shared/lib/page.ts`).

## The database decides

Most of Quire's security is in Postgres, not in this code: row-level security on every table,
column grants, and functions that check who is asking (`supabase/migrations`, tested in
`supabase/tests/database`). The app reads and writes as the signed-in person and gets back only
what they may see. So a query here rarely filters by permission, and an action's checks are
about well-formed input, not about who may do it.

There are four Supabase clients in `src/shared/lib/supabase`, and which one a piece of code
uses says whose rights it runs with:

| Client                                     | Runs as                         | For                                                     |
| ------------------------------------------ | ------------------------------- | ------------------------------------------------------- |
| `createSupabaseServerClient` (`server.ts`) | The signed-in person, or nobody | Pages, queries, actions. `clientWithViewer` adds the id |
| `createSupabaseBrowserClient`              | The same, from the browser      | Signing in, uploading photos                            |
| `createSupabasePublicClient`               | Nobody, with no cookies         | RSS and the sitemap, which are the same for everyone    |
| `getAdminClient` (`admin.ts`)              | The service role, past all RLS  | Only what a person must not do themselves (see below)   |

The admin client is null without `SUPABASE_SERVICE_ROLE_KEY`, and what needs it then quietly
does nothing. It is used for counting views, sending email and pushes, moving photos between
buckets, the link checks, making invited accounts, and showing moderators what is hidden.

## After the response, and on a schedule

Some work shouldn't hold up the person who caused it. `emailSoon()`, `pushSoon()` and
`screenNow()` run it right after the response is sent. Whatever that misses (a scheduled post
going live, a failed send) is picked up by two routes a cron calls with `CRON_SECRET`:
`/api/email/dispatch` and `/api/push/dispatch` (which also sweeps the link checks). Each email
and notification is claimed in the database by exactly one run, so overlapping runs never send
twice. [email.md](email.md) and [push.md](push.md) have the detail.

## Photos

A post's photo has one address for life, `/media/<writer id>/<file>`
(`shared/lib/media-path.ts`). The file sits in the public bucket while its post is public and
moves to the private one when the post is for friends (`features/media/settle.ts`); public
photos are then served straight from storage's CDN, private ones through links signed for a
reader who may see the post (`features/media/signed.ts`, `src/app/media`).

## Feature switches

`shared/lib/features.ts` is the one place that says which parts of Quire are on. A feature
that is off is hidden, not removed: pages call `requireFeature`, components `useFeature` or
`<IfFeature>`. `FEATURE_<NAME>=on|off` overrides a default per deployment.
