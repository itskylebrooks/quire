# Testing

Four layers, from fastest to most complete. Everything except the unit tests needs the local
Supabase stack and `.env.local` (`pnpm bootstrap` sets both up; see the README). Browser tests
need Chromium once: `pnpm exec playwright install chromium`.

| Command              | What                                                              | Time   |
| -------------------- | ----------------------------------------------------------------- | ------ |
| `pnpm test`          | Unit tests of pure logic (`tests/*.test.ts`)                      | ~1 s   |
| `pnpm test:db`       | Database rules and security, in pgTAP (`supabase/tests/database`) | ~1 s   |
| `pnpm test:api`      | The REST and Storage APIs as browsers see them (`tests/api`)      | ~2 s   |
| `pnpm test:e2e`      | Whole journeys in a real browser with Playwright (`tests/e2e`)    | ~80 s  |
| `pnpm test:e2e:prod` | The same, against a production build (steadier; what CI runs)     | ~2 min |
| `pnpm test:all`      | All four, in that order                                           |        |

CI (`.github/workflows/ci.yml`) runs all of them on every push to `main` and on pull requests,
with the browser tests split across three machines (`--shard`). A pull request that only changes
`docs/` or Markdown files runs only the formatting, lint, types and unit tests.

The database, API and browser tests first check that the local database has every migration in
`supabase/migrations` (`scripts/check-migrations.mjs`), and stop with the fix when it doesn't:
`pnpm bootstrap` (or `supabase migration up`) after pulling. `pnpm dev` only warns.

## Database tests (pgTAP)

Most of Quire's security lives in the database: row-level security, column grants, and
functions that check who's asking. These tests act as signed-out visitors, readers, authors,
moderators and suspended accounts, and check what each can read and change.

- `01_surface.test.sql` pins the whole client-facing surface: every table has row-level
  security, the exact privileges of `anon` and `authenticated` on every table, view and column,
  which functions they can call, and that new tables and functions start closed. **When a
  migration changes the surface on purpose, this test fails: check the change is intended, then
  update the expected list.**
- `02` posts (states, slugs, pins, topics); `03` Friends posts on every surface; `04` social
  features; `05` moderation; `06` discovery; `07` accounts; `08` push notifications; `09`
  private settings, email queues, digests and writer stats; `10` email to accounts only,
  retries, where readers come from and drafts kept private; `11` saved posts and grouped
  notifications; `12` notification emails;
  `13` photo posts; `14` recommendations; `15` follow lists (their order, "Follows you",
  private lists, and friends kept private); `16` friend requests; `17` to `22` later features
  (Friends-only sections, the age confirmation, Quire's own account, reader days, ranking,
  invite links); `23` the hardening before launch (pending edits, comment deletion, views on
  Friends posts, sizes); `24` statements of reasons, report outcomes, Terms versions and the
  unlinking of old views; `25` and `26` invite tokens and accounts by invite; `27` direct
  messages (friends only, who reads what, no read receipts, limits, reports, ending); `28`
  mentions (the list under @, and who can mention me); `29` photos among friends (reactions on
  cards, private uploads); `30` the daily email budget and a failed replies email's second try;
  `31` the automatic link checks (what is held, the blocked sites, the queue).

Each file runs in a transaction that's rolled back, so nothing is left behind. Helpers in
`supabase/tests/helpers.psql`:

```sql
select tests.user('writer') as writer \gset        -- an account with that handle
select tests.as_user(:'writer');                   -- act as them
select tests.as_anon();                            -- act as a signed-out visitor
reset role; select tests.as_nobody();              -- back to the test runner
```

## API tests (Vitest)

They call the REST and Storage APIs with real user sessions, the way the browser does, to catch
anything the database tests can't see: embedded selects, storage rules, error codes. Each file
creates its own accounts through the auth admin API and deletes them afterwards.

## Browser tests (Playwright)

Whole journeys, with several people in separate sessions: signing in with a real email code
(read from the local Mailpit), writing and publishing, comments, reactions, recommendations, reports and
blocks, the moderation loop, renaming, exporting and deleting an account, and crossing between
accounts.

- They reuse a running `pnpm dev` on port 3000, or start one (`E2E_BASE_URL` points elsewhere).
- They see Quire with the features that are on by default (`src/shared/lib/features.ts`:
  today everything but Trending). A test that needs another setting switches it for itself:
  `testWith('trending')('…', …)` gives every browser the test opens a `quire-features` cookie
  (`!stats` turns one off), which the server honors only with `FEATURES_FROM_COOKIE=1` (set by
  `pnpm bootstrap` in `.env.local`; never in production). `features.spec.ts` checks every
  surface a switch hides, both ways.
- Each test creates its own accounts and deletes them afterwards, so your local data is
  untouched.
- Sign-in emails are rate-limited by Supabase; `supabase/config.toml` raises the local limit to
  100 an hour for this.
- On failure, Playwright keeps a trace: `pnpm exec playwright show-trace test-results/…/trace.zip`.

## Notifications and the installable app

- **Database:** `08_push.test.sql` covers devices (private, push services only, moving
  between accounts, at most 20), preferences, and the outbox handing each notification out once.
- **API:** `tests/api/push.test.ts` runs the real sender against a fake push service on this
  machine (HTTPS with a throwaway certificate; `PUSH_ALLOW_LOCAL_ENDPOINTS=1` lets the sender
  reach it, never in production), then decrypts what arrived: encryption and signing, sending
  once, no comment text, preferences, moderation notices, every device, dropped devices,
  addresses that aren't push services.
- **Browser:** `tests/e2e/pwa.spec.ts` checks the manifest, icons and service worker, the
  offline page, a push delivered to the service worker (through Chrome DevTools) showing the right
  notification, and turning notifications on and off in Settings (the browser's push service
  is stood in for, so tests never contact Google).

The browser tests use full Chromium in its new headless mode; Playwright's lighter headless
shell can't show notifications.

## Languages, email and stats

- **Unit:** `tests/i18n.test.ts` checks that all six message files have exactly the English
  keys, the same placeholders and tags, and that every message formats in its language; plus
  language negotiation, localized dates and pushes.
- **Database:** `09_email_stats.test.sql`: settings are private (and the digest schedule isn't
  writable), mutes are per person, the outbox and claim functions are the server's alone, a new
  post is queued only for followers who want it (not muted, opted out or blocked), scheduled
  and withdrawn posts, every email claimed once, re-checks at sending time, the daily cap,
  Monday-morning digests and what goes in them, and stats scoped to the writer.
- **API:** `tests/api/email.test.ts` sends real emails through the local Mailpit (SMTP on 54325) and reads them back: the recipient's language, links, `List-Unsubscribe` headers,
  sending once, one-click unsubscribe (and forged links refused), Friends posts, and a digest.
- **Browser:** `languages.spec.ts` (browser language, the picker, an account's language on a
  new device, server errors translated, posts untouched) and `email-stats.spec.ts` (email
  settings, the envelope on a blog, an email's unsubscribe link, the stats page).

## Adding tests

- **A new table, view or function:** the surface test will fail until you add its grants to the
  expected list. Then add behavior tests for its policies (who can read, who can write, what
  they can't set).
- **A new feature:** a database test for its rules, an API test if it's exposed through REST or
  Storage in a new way, and a browser test for the journey.
