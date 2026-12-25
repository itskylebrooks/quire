# Deploying

What a copy of Quire needs once there is a server: the steps that take accounts, keys or
infrastructure and so can't be done by `pnpm bootstrap`. It assumes a hosted Supabase project
and Vercel, which is how quire.blog runs; any Node host works for the app. `example.com` stands
for your own address throughout.

If you run a copy for other people, two things come first. The license (AGPL-3.0, `LICENSE`)
asks you to offer them the source of the version you run. And the name "Quire", its logo and
its legal texts are not yours to use (`README.md`): give your copy its own name and fill in §8
with your own details.

## 1. Hosting and database

- Create a hosted Supabase project and link it (`supabase link`). Apply the migrations with
  `supabase db push --remote`, and push the sign-in settings and both email templates from
  `supabase/config.toml` with `supabase config push`. `[remotes.production]` in that file
  holds what differs from local (the site address, one code a minute): put your own project
  ref and addresses there. Later migrations go out the same way; check first with
  `supabase db push --dry-run --remote` and `supabase config diff`.
- Supabase → Authentication → Rate Limits: raise "emails sent per hour" from the default to
  about 100 (config push doesn't manage it).
- Deploy the app. Set every variable in `.env.example`: the Supabase URL and keys,
  `NEXT_PUBLIC_SITE_URL=https://example.com`, `VIEW_HASH_SECRET`, the VAPID keys
  (`pnpm dlx web-push generate-vapid-keys`), `CRON_SECRET`, `EMAIL_SECRET`. Generate the
  secrets with `openssl rand -base64 32` and never reuse them between environments. Leave the
  `FEATURE_*` variables empty: the code's defaults are the ones meant (docs/decisions.md).
  Never set `FEATURES_FROM_COOKIE` here; it's for local development and tests. Host
  integrations (Supabase's, Sentry's) tend to add variables the app never reads, `POSTGRES_*`,
  `SUPABASE_JWT_SECRET` and the like; remove them so fewer secrets sit in the functions'
  environment.
- In Supabase → Project Settings → JWT Signing Keys, switch the project to an asymmetric key
  (ECC or RSA). Quire checks every request's session against the project's public key itself
  (`getClaims` in `src/middleware.ts` and `src/shared/lib/supabase/server.ts`), with no round
  trip to Auth; with the legacy shared secret it has to ask Auth on every page, which works but
  is slower. Nothing in the app changes.
- Point your domain at the host and confirm HTTPS works (HSTS is already sent). Cookies get
  their Secure flag from `NEXT_PUBLIC_SITE_URL` starting with `https:`.
- Run `pnpm test:e2e` against the deployed site once (`E2E_BASE_URL=https://example.com`) with
  a throwaway account, to catch anything environment-specific. Expect the tests of hidden
  features (those using `testWith`) to fail there: they switch features on with a cookie that
  production ignores.

## 2. Email

- Choose an SMTP provider (Resend, Postmark, Amazon SES, Mailgun…). Verify your domain with
  SPF, DKIM and DMARC. Set `SMTP_URL` and `EMAIL_FROM` (docs/email.md).
- Start DMARC at `p=none` with a reporting address (`rua=mailto:…`), and once a few weeks of
  reports show nothing but your own senders, move to `p=quarantine`.
- Mind the provider's daily cap. Sign-in codes (Supabase SMTP) and Quire's own email usually
  share one account, and once a cap is used up nobody gets a code until it resets. Quire's own
  email keeps to a daily budget (`EMAIL_DAILY_LIMIT`, 1,500 by default; docs/email.md): set it
  well under the cap.
- Send yourself one of each from production: a sign-in code, a new-post email, a digest, a
  replies email. Check they land in the inbox (not spam) in Gmail, iCloud and Outlook.
- Set up the provider's bounce and complaint webhooks. A hard bounce just fails and retries up
  to five times; the provider's suppression list stops repeat sends. If volume grows, handle
  bounces in the app (switch the setting off).

## 3. Scheduled jobs

Two endpoints need calling on a schedule, each with `Authorization: Bearer $CRON_SECRET`:

- `GET /api/push/dispatch` every minute (browser notifications for scheduled posts, retries).
- `GET /api/email/dispatch` every five minutes (new-post emails, digests, replies emails,
  retries, old notifications).

Vercel's crons run at most once a day on the free (Hobby) plan, so use Supabase's, which are
free. The secret sits in Supabase Vault, not in the job.

- In Supabase → Database → Extensions, enable `pg_cron` and `pg_net`.
- In the SQL editor, store the secret (the same value as `CRON_SECRET` on the host):

  ```sql
  select vault.create_secret('<CRON_SECRET>', 'cron_secret',
    'Bearer token for Quire''s cron endpoints');
  ```

- Schedule both jobs:

  ```sql
  select cron.schedule('quire-push', '* * * * *', $$
    select net.http_get(
      'https://example.com/api/push/dispatch',
      headers => jsonb_build_object('Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      timeout_milliseconds => 30000
    );
  $$);
  select cron.schedule('quire-email', '*/5 * * * *', $$
    select net.http_get(
      'https://example.com/api/email/dispatch',
      headers => jsonb_build_object('Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      timeout_milliseconds => 60000
    );
  $$);
  ```

- A few minutes later, check they answer 200:
  `select status_code, created from net._http_response order by created desc limit 5;` (and
  `cron.job_run_details` for the jobs themselves). Sentry's Crons page shows both once it's
  set up (§5).

To change the secret later: `select vault.update_secret((select id from vault.secrets where
name = 'cron_secret'), '<new value>');`. On a paid Vercel plan, crons in `vercel.json` work
too (Vercel sends the header itself); use one or the other, not both.

## 4. Rate limits at the edge

The app limits search (60 a minute) per address, in memory, per instance. That stops one
misbehaving client; it doesn't stop a flood across instances. Add rules at the host's firewall
(Vercel Firewall or Cloudflare):

- `/api/*` and server-action POSTs: a few hundred requests a minute per IP.
- `/login` and Supabase's `/auth/v1/otp`: sign-in code requests, about 10 an hour per IP.
  (Supabase also rate-limits emails per hour project-wide; raise `email_sent` there to match
  real traffic.)
- `/search` and `/@*/rss`: cheap to serve but easy to hammer; cap per IP.
- Turn on the host's bot protection / managed rules.
- Switch on the bot check (Cloudflare Turnstile, free, invisible to most people). Anyone can
  ask for a sign-in code to any address, so a script could use the sign-in form to mail
  thousands of strangers, and the spam reports that follow would hurt your sending reputation.
  Supabase's rate limits slow that; only a bot check stops it. It's built and off until it has
  keys:
  - In the Cloudflare dashboard, Turnstile → Add widget, with your hostname, mode Managed. Set
    `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in the host's environment: the sign-in form then shows
    the check and sends its token.
  - Make Supabase refuse to send a code without a good token:
    `[remotes.production.auth.captcha]` in `supabase/config.toml`, pushed with
    `supabase config push` while `TURNSTILE_SECRET_KEY` is in the shell (the file reads it
    with `env()`; the dashboard's Attack Protection page shows the result). The same push sets
    the redirect list. Keep it to exact addresses: a pattern for preview deployments can match
    other teams' addresses on the same host, and previews sign in by code, which needs none.
  - Set the same secret as `TURNSTILE_SECRET_KEY` in the host's environment: the contact form
    (`/contact`) checks its own tokens with Cloudflare. Without it the form has only its rate
    limit (5 an hour per address) and the hidden field.
- Link check (docs/moderation.md, "The automatic link check"): in Google Cloud, create a
  project, link a billing account (the first 100,000 lookups a month are free), enable the
  **Web Risk API**, and create an API key restricted to it. Set it as `WEB_RISK_API_KEY` in
  the host's environment, and optionally a budget alert in Google Cloud. Until it's set, the
  blocklist and the spam rules still run; if it's never set, make `processors.linkCheck` in
  `operator.ts` null so the Privacy page doesn't name Google.

## 5. Error monitoring

Sentry is wired in and off until it has a key. With a key, it reports server errors (pages,
actions, API routes, cron jobs), browser errors (the editor, menus, dialogs) and crashes of the
whole page, times a tenth of requests, and checks in from both cron jobs so a job that stops
running raises an alert. Browser reports go through `/monitoring` on the site's own domain (ad
blockers can't hide them; the content security policy stays "self only").

Before anything leaves the server, `src/shared/lib/sentry-scrub.ts` removes email addresses,
cookies, auth headers, IP addresses, unsubscribe tokens and other keys from addresses, local
variables and request bodies. `tests/api/sentry.test.ts` checks that against the real SDK.
Session replay is off.

- Create a Sentry account and a **Next.js** project. Pick the **EU data region** if the readers
  are mostly in Europe.
- Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (the same DSN) in the host's environment, and
  `NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` (`preview` for preview deployments). Check both
  are there if an integration set them up: with only `NEXT_PUBLIC_SENTRY_DSN`, the server, the
  actions and both crons' check-ins report nothing.
- For readable stack traces: create an auth token (Settings → Auth Tokens, scope
  `project:releases`) and set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` for builds.
  Source maps are uploaded, then deleted from the deployment.
- In Sentry → Settings → Security & Privacy, turn on "Data Scrubber" and "Use Default
  Scrubbers" too (a second net behind Quire's own scrubbing).
- Alerts:
  - Any new issue → email (and Slack, if used).
  - More than 10 events in 5 minutes → email (something broke for everyone).
  - Crons: `email-dispatch` and `push-dispatch` appear under Crons after their first run; turn
    on alerts for missed and failed check-ins. A job that hangs fails after four and a half
    minutes with an error naming the part that hung ("push-send was still running after 270
    s"), before the host stops the function at five and leaves only "Task timed out" in logs
    that a free plan keeps for an hour (`src/shared/lib/cron-monitor.ts`).
- Feedback: Send feedback in the account menu appears once the DSN is set. What people send
  lands in Sentry → User Feedback, tagged with their account ID and language (look the account
  up in Supabase to reply). Turn on an alert for new feedback. Sentry keeps it 30 days on the
  free plan, 90 on paid ones; the Privacy page promises no more than 90.
- Deploy, then check it works: trigger one error (e.g. temporarily call a server action with
  bad input that throws) and see it arrive with no personal data in it.
- Also add the host's log drain (Vercel → Log Drains) so the JSON error lines are searchable
  alongside.

## 6. Backups

- Confirm daily backups are on in Supabase (Pro plan: daily, 7 days; PITR if you want
  point-in-time).
- Do one restore drill: restore yesterday's backup into a scratch project, run
  `supabase test db --remote=<its connection string>` against it (`pnpm test:db` checks the
  local database first), note how long it took. Repeat twice a year.
- Photos aren't in the database backup. `.github/workflows/photo-backup.yml` copies both
  buckets (`images`, and `post-images` for Friends posts) every night to a separate store.
  Photos deleted since the last run are kept 30 days under `deleted/<date>/`, then removed, so
  an accident can be undone and a deleted account's photos still really go.
  - Create a bucket elsewhere: Cloudflare R2 (no download fees) or Backblaze B2; a private
    bucket and an API token that can read and write only it. It must not keep old versions, or
    purged photos linger as hidden ones: R2 doesn't; on B2 set the bucket's lifecycle to "Keep
    only the last version". On R2, use the Standard storage class: Infrequent Access bills
    retrievals and 30 days minimum per object, which a nightly sync that deletes would pay
    again and again.
  - In Supabase → Storage → S3 Connection: enable it, note the endpoint and region, and create
    an access key.
  - In GitHub → Settings → Secrets and variables → Actions, add the **secrets**
    `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`, `PHOTO_BACKUP_ACCESS_KEY_ID`,
    `PHOTO_BACKUP_SECRET_ACCESS_KEY`, and the **variables** `SUPABASE_S3_ENDPOINT`
    (`https://<ref>.storage.supabase.co/storage/v1/s3`), `SUPABASE_S3_REGION`,
    `PHOTO_BACKUP_ENDPOINT` (for R2: `https://<account>.r2.cloudflarestorage.com`, or with
    `.eu.` before `r2` for a bucket with the EU jurisdiction, which answers on no other host),
    `PHOTO_BACKUP_PROVIDER` (`Cloudflare` for R2, `Other` otherwise) and, last,
    `PHOTO_BACKUP_BUCKET`, which switches it on.
  - Actions → Photo backup → Run workflow, once by hand; check the Report step lists both
    buckets. Then it runs nightly.
  - Include photos in the restore drill: copy a few back with
    `rclone copy backup:<bucket>/current/images/<user id> …` and open them.

## 7. Scale, when it comes

- Email volume: a post from a blog with thousands of followers means thousands of sends from
  one cron tick. The queue, batching (5 at a time) and retries are in place; when ticks start
  taking longer than the interval, move sending to a proper queue (Vercel Queues, or a worker
  reading `post_email_queue`), or raise the provider's rate and the batch size.
- Images: uploads are shrunk and stripped in the browser, but served straight from Supabase
  Storage. Put a CDN or Supabase's image transformations in front when bandwidth matters.
- Search: full-text search runs in Postgres; fine to hundreds of thousands of posts. Beyond
  that, a dedicated index.

## 8. Legal and policy pages

A site that hosts other people's writing and moderates it needs its own terms, and they have
to name whoever runs it. The pages exist (`/terms`, `/privacy`, `/rules`, `/impressum`), linked
from sign-in, About and the menu, in English and German (`src/features/legal/texts/`); the
other interface languages read the English with a note. They are quire.blog's: written from
what Quire does, for its operator, under German law. For your own copy, treat them as a
starting point and have them checked for where you are.

- Put your own details in `src/features/legal/operator.ts`: who is responsible, the postal
  address where the law asks for one, the contact addresses, where data is stored, how
  transfers abroad are covered, and the processors you actually use. A detail left null is left
  out of the texts, not shown as a blank.
- The date in `effective` is also the Terms' version: accounts record which one they accepted,
  and changing the date asks everyone to accept again (a bar on every page, nothing blocked).
- Set up the mailboxes the pages name and send a test to each: `contact` (questions, appeals,
  the Digital Services Act's contact point for users), `abuse` (reports from outside the app,
  the contact point for authorities, `/.well-known/security.txt`) and `privacy` (data
  requests). The Impressum's own address also receives the contact form (`/contact`).
- Sign-ups: `INVITE_ONLY` in `operator.ts` and `enable_signup` under `[auth]` in
  `supabase/config.toml` go together, the second pushed with `supabase config push` right
  after the deploy. Open: anyone can sign up, and an invite link still makes its newcomer
  follow the inviter and ask to be friends. Closed: set `INVITE_ONLY` to true and
  `enable_signup` to false.
- Keep the Privacy page in step with the code: retention (notifications 30 days, moderators'
  notices a year, views linked to a reader 90 days and kept as counts 400, backups as long as
  your database plan keeps them, deleted photos 30 days in the photo backup), cookies (session,
  `quire-locale`, `theme`, `quire-tz`, `quire-handle`, `quire-invite`), the processors, and the
  embed providers (loaded on a tap only).
- Paperwork outside the app, in the EU: data processing agreements with each processor, a
  record of processing activities, a plan for data breaches (72 hours to report), and a plan
  for the worst content, including the Digital Services Act's duty to tell the authorities
  (Art. 18).

## 9. First week

- Create the site's own account before anyone else signs up: sign in with an address you keep,
  finish the welcome step with any handle, then in Supabase's SQL editor run
  `select public.make_official(id) from profiles where handle = '<it>';`. It becomes @quire
  with the Official mark, and every account follows it from then on (any that already exist
  are added). Post updates there: they reach the feed and the bell, not email or browser
  notifications.
- Make yourself a moderator: `insert into public.moderators (user_id) values ('<your id>')`.
- Watch `/moderation`, the error alerts and the email provider's dashboard daily.
- Check `pnpm audit --prod` weekly; update Next.js on its patch releases.
- Supabase → Advisors → Security should show no errors. Some warnings are expected: the
  functions `anon` may call are lookups or return only counts, and the password and MFA rules
  don't apply to sign-in by code.
