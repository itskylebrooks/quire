# Quire

**Photos and words from people you know.** Quire is a calm place to share photos and writing
with your friends, and with everyone when you want to. It runs at [quire.blog](https://quire.blog).

![The home feed: posts from people you follow, in the order they shared](docs/screenshots/home-light.png)

Every post has a title: sometimes a few photos from a weekend, sometimes an essay thought about
for weeks. For each post the writer decides whether it is for their friends or for everyone.

## What it stands for

- **No ads.** Nothing on Quire is for sale, including attention. It will be paid for by people
  who want more from it.
- **No AI.** No AI features, and AI crawlers are blocked from people's posts.
- **A feed in order.** Following shows the people you follow, in the order they shared. Topics
  is ranked by one plain formula, the same for everyone, never by what you did.
- **Friends are friends.** Friends posts reach friends only, and nobody learns who your friends
  are.
- **Photos keep their secrets.** Location and camera data are removed before a photo leaves the
  device.
- **Your words stay yours.** Import from other platforms, export everything in one click, delete
  the account for good.

[docs/decisions.md](docs/decisions.md) says why each of these is the way it is.

## What's in it

<p>
  <img src="docs/screenshots/phone-home-dark.png" width="24%" alt="The Following feed on a phone, dark theme">
  <img src="docs/screenshots/phone-profile-light.png" width="24%" alt="A person's page on a phone">
  <img src="docs/screenshots/phone-photos-light.png" width="24%" alt="A photo post on a phone">
  <img src="docs/screenshots/phone-messages-dark.png" width="24%" alt="A conversation on a phone, dark theme">
</p>

- **Posts:** essays in a block editor (headings, quotes, callouts, images, embeds) and photo
  posts (a carousel of photos with one description); Public or Friends, drafts, scheduling,
  pinned posts, sections on a page.
- **Pages made for reading:** a narrow column, generous type, light and dark themes, reading
  time, comments with mentions, reactions, recommendations, Read later.
- **Following along:** the Following and Topics feeds, Explore and search, new posts by email
  or as a weekly digest (with or without an account), browser notifications, RSS, an
  installable app.
- **Friends and messages:** a friends list for Friends posts, and private messages.
- **For writers:** stats only the writer sees, import from Substack, Medium, Telegraph and
  Teletype, a full export.
- **Safety:** reports, a moderators' queue, blocks, automatic checks without AI, rate limits.
- **Six languages:** English, German, Spanish, French, Italian and Russian.

| Writing                                                       | Reading                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------- |
| ![The editor with a draft](docs/screenshots/editor-light.png) | ![An essay, dark theme](docs/screenshots/post-dark.png) |

![Messages, dark theme](docs/screenshots/messages-dark.png)

The screenshots show sample content like the one `pnpm bootstrap` loads; its "photos" are drawn by
the seed script. [docs/spec.md](docs/spec.md) describes everything Quire does, in detail.

## Rights

Quire is not open source. The code is published so anyone can read it, learn from it and check
that Quire does what it says. All rights are reserved: see [LICENSE.md](LICENSE.md). In short,
you may read the code and run it on your own machine to try it or to prepare a contribution;
you may not deploy it, publicly or privately, or redistribute it. Contributions are welcome:
see [CONTRIBUTING.md](CONTRIBUTING.md).

## Stack

Next.js 15 (App Router, Turbopack in development) and React 19, Supabase (auth, Postgres with
row-level security, storage), TipTap editor, Tailwind CSS, next-intl (languages), nodemailer
(email), web-push (notifications), Lucide icons. Tests: Vitest, pgTAP and Playwright.

## Getting started

Once per machine: Node 24, Docker (Docker Desktop, or `brew install colima docker && colima
start --cpu 2 --memory 4`) and the Supabase CLI (`brew install supabase/tap/supabase`). Then:

```sh
corepack enable   # pnpm, at the version the project pins
pnpm bootstrap    # dependencies, the local Supabase, .env.local, sample pages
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
| `scripts/seed*.ts`                   | Six sample people, long and short posts, photo posts, friends and messages  |
| `scripts/setup.mjs`                  | `pnpm bootstrap`                                                            |
| `scripts/check-migrations.mjs`       | Stops the tests when the local database is missing a migration              |

## Deploying

[docs/launch.md](docs/launch.md) is the checklist: hosting, SMTP, crons, edge rate limits, error
monitoring, backups, legal pages.
