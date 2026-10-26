# Quire

A calm place to write and read: essays and photo posts on personal blogs, followed through
feeds (Following, Topics, Trending), email and browser notifications, with Public or Friends
posts and stats for writers, in six languages. No ads, no AI, nothing pushed at you that you
didn't choose. See [docs/spec.md](docs/spec.md) for the product and
[docs/decisions.md](docs/decisions.md) for why it is the way it is.

## Stack

Next.js 15 (App Router, Turbopack in development) and React 19, Supabase (auth, Postgres with
row-level security, storage), TipTap editor, Tailwind CSS, next-intl (languages), nodemailer
(email), web-push (notifications), Lucide icons. Tests: Vitest, pgTAP and Playwright.

## Getting started

Once per machine: Node 24, Docker (Docker Desktop, or `brew install colima docker && colima
start --cpu 2 --memory 4`) and the Supabase CLI (`brew install supabase/tap/supabase`). Then:

```sh
corepack enable   # pnpm, at the version the project pins
pnpm bootstrap    # dependencies, the local Supabase, .env.local, sample blogs
pnpm dev          # http://localhost:3000
```

`pnpm bootstrap` is safe to run again (after pulling, say): it applies new migrations and fills
in anything missing, and never wipes the database or overwrites `.env.local`. Nothing needs an
account anywhere: the database, storage and email all run locally.

Sample accounts sign in as `mira@quire.test`, `tomas@quire.test`, `lena-reads@quire.test`,
`anya@quire.test`, `sam-k@quire.test` and `noor@quire.test`. Every email (sign-in codes, new
posts, digests) arrives in Mailpit at http://127.0.0.1:54324; Supabase Studio is at
http://127.0.0.1:54323. Google and Apple sign-in stay off until you add their keys: see
[docs/sign-in-providers.md](docs/sign-in-providers.md).

The development server compiles each page the first time it's opened and runs React's checks,
so it's slower than the real thing. To feel the speed readers get: `pnpm build && pnpm start`.

The local Supabase runs only what Quire uses (no Realtime, Edge Functions or log analytics),
which keeps it to eight containers. Colima's disk file grows as Docker churns and doesn't hand
space back on its own; it trims weekly while running, and this returns it any time:
`colima ssh -- sudo fstrim -a`.

| Script           | What                                                         |
| ---------------- | ------------------------------------------------------------ |
| `pnpm bootstrap` | Set up or bring up to date: dependencies, Supabase, settings |
| `pnpm dev`       | The development server                                       |
| `pnpm check`     | Formatting, lint, typecheck, unit tests, production build    |
| `pnpm test:all`  | Unit, database, API and browser tests (docs/testing.md)      |
| `pnpm db:reset`  | Recreate the local database and seed sample content          |
| `pnpm seed`      | Add any missing sample content, keeping what's there         |
| `pnpm db:types`  | Regenerate `database.types.ts` after a schema change         |
| `pnpm icons`     | Regenerate the app and notification icons                    |

Browser tests need Chromium once: `pnpm exec playwright install chromium`. GitHub Actions
(`.github/workflows/ci.yml`) runs everything on every push to `main` and on pull requests.

## Commits

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org):

```text
type(scope): what changed, in the imperative

Why it changed, when that isn't obvious. Wrapped at 100 columns.
```

- **Types:** `feat` (something new for people using Quire), `fix` (a bug), `docs`, `style`
  (formatting only), `refactor`, `perf`, `test`, `build` (dependencies, tooling), `ci`, `chore`.
- **Scope** (optional): the area, usually a folder under `src/features` or `db` for migrations,
  e.g. `feat(editor): heading buttons in the top bar`, `fix(db): keep three pins at most`.
- **Subject:** lowercase, no period, up to about 72 characters.
- **Breaking changes:** `feat(api)!: …`, with a `BREAKING CHANGE:` line in the body.

## Docs

| Doc                                               | What                                           |
| ------------------------------------------------- | ---------------------------------------------- |
| [spec.md](docs/spec.md)                           | What Quire does, and what's next               |
| [decisions.md](docs/decisions.md)                 | Choices that shape Quire, and why              |
| [pro.md](docs/pro.md)                             | A draft of a paid plan for writers (not built) |
| [languages.md](docs/languages.md)                 | The six interface languages, and adding text   |
| [launch.md](docs/launch.md)                       | What to do once there is a server              |
| [email.md](docs/email.md)                         | New-post emails, weekly digests, SMTP and cron |
| [push.md](docs/push.md)                           | Browser notifications and the installable app  |
| [moderation.md](docs/moderation.md)               | Reports, moderators, suspensions, rate limits  |
| [sign-in-providers.md](docs/sign-in-providers.md) | Google and Apple sign-in                       |
| [testing.md](docs/testing.md)                     | The four test layers                           |

## Layout

| Path                                 | What                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `src/app`                            | Routes. `/@handle/...` URLs are rewritten to `/u/...`                       |
| `src/i18n`, `messages`               | Language choice, translators, and the six message files                     |
| `src/features/posts`                 | Content model, Supabase queries, post renderer                              |
| `src/features/editor`                | TipTap editor, slash menu, publish panel, server actions                    |
| `src/features/photos`, `media`       | Photo posts (carousel, viewer); private photo serving                       |
| `src/features/friends`               | The friends list and each post's audience                                   |
| `src/features/notifications`         | The notifications panel                                                     |
| `src/features/feed`, `blog`          | Post cards, feeds, blog pages and sidebar                                   |
| `src/features/comments`, `reactions` | Comment threads, reactions and their actions                                |
| `src/features/social`, `topics`      | Follows, follow lists; topics and their pages                               |
| `src/features/saved`                 | Saved posts (the reading list)                                              |
| `src/features/email`, `push`         | Email sending, digests, unsubscribe; browser notifications                  |
| `src/features/stats`                 | Writers' stats                                                              |
| `src/features/moderation`            | Reports, blocks, the moderators' queue and actions                          |
| `src/features/settings`, `account`   | Settings sections; export and account deletion                              |
| `src/shared`                         | UI pieces, Supabase clients, helpers                                        |
| `supabase/migrations`                | Database schema with row-level security (one baseline, then new migrations) |
| `supabase/tests`, `tests`            | Database, unit, API and browser tests                                       |
| `scripts/seed*.ts`                   | Six sample blogs, long and short posts, photo posts                         |
| `scripts/setup.mjs`                  | `pnpm bootstrap`                                                            |
| `scripts/check-migrations.mjs`       | Stops the tests when the local database is missing a migration              |

## Deploying

[docs/launch.md](docs/launch.md) is the checklist: hosting, SMTP, crons, edge rate limits, error
monitoring, backups, legal pages.
