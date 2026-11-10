# Launch checklist

What's left to do once there is a server. Everything that could be built and tested locally
is done; these steps need accounts, keys or infrastructure that only exist in production.
Checked against production on 2026-11-07: a ticked box is one that was seen working, not one
that was meant to be done.

## Where it stands (2026-11-09)

The short answer to "what's left before going public", kept current so nobody has to read the
whole list again; the sections below hold the details. Going public is two switches thrown
together (§8, the invite-only item): `INVITE_ONLY = false` in `operator.ts` and
`enable_signup = true` in `supabase/config.toml` (Topics, Explore and Stats are on in the code
since 2026-11-10; Trending stays hidden). Running: the site on quire.blog, sign-in by email code behind Turnstile, Resend for
email, the two crons, error reports to Sentry, daily database backups on Supabase and the
nightly photo backup to R2. The direction set on 2026-11-09 ("photos and words from people you
know", docs/decisions.md) is in the app: the About page and site description, "page" for a
person's place, the invite link in welcome, the publish panel's memory. Still to do, in the
order it matters:

**Before strangers can sign up**

1. The Impressum's postal address (§8): required by law for a site run from Germany, so a
   fault today, not only at release. A forwarding address service or the home address.
2. `storage.transfers` in `operator.ts` (§8): one sentence per language on how data leaving
   the EU is covered (Sentry's region, Cloudflare's standard contractual clauses).
3. The eight legal texts reviewed by a lawyer or a vetted generator, and the Terms'
   `effective` date set once they're final (§8).
4. The three mailboxes the pages name receive mail: one test message to each (§8).
5. Sign-in codes through Brevo, not Resend (§2), so notification mail can't use up the quota
   sign-in needs; then Supabase's "emails sent per hour" raised from the default (§1): sized
   for a dev project, it would lock sign-ins out on the first busy evening. Dashboard only.

**For the first week**

6. Bounce and complaint webhooks from Resend (§2): today a hard bounce fails quietly.
7. One of each email sent to yourself from production, and one e2e run against quire.blog
   (§1, §2).
8. Sentry alerts and the data scrubber (§5), waiting on a working Sentry dashboard sign-in
   (the Vercel SSO lands on Sentry's login page; the reset mail never reaches the Apple relay
   address of the Vercel account).
9. Rate limits at the edge for `/api/*`, search and RSS (§4); Turnstile covers sign-in.
10. Supabase: asymmetric JWT signing key (§1), the `search_path` advisor (§9).
11. DMARC from `p=none` to reporting, then quarantine (§2).

**Later**: the restore drill, photos included (§6); data processing agreements with the
processors (§8); the scale notes (§7).

When one of these is done, tick its box in its section and take it out of here; when the
date above is more than a few weeks old, check the list against production again.

## 1. Hosting and database

- [x] Create the hosted Supabase project: "Quire", Frankfurt (`ufklaxaazzohfduxlgej`, linked).
      Migrations applied (`supabase db push --remote`); sign-in settings and both email templates pushed
      from `supabase/config.toml` (`supabase config push`, which takes `[remotes.production]`
      for what differs from local: the site address, one code a minute). Later migrations go
      out the same way; check first with `supabase db push --dry-run --remote` and `supabase config diff`.
- [ ] Supabase → Authentication → Rate Limits: raise "emails sent per hour" from the default to
      about 100 (config push doesn't manage it), which Brevo's 300 a day covers.
- [x] Deploy the app (Vercel is the assumed host). Set every variable in `.env.example`:
      Supabase URL and keys, `NEXT_PUBLIC_SITE_URL=https://quire.blog`, `VIEW_HASH_SECRET`,
      the VAPID keys (`pnpm dlx web-push generate-vapid-keys`), `CRON_SECRET`, `EMAIL_SECRET`.
      Generate the secrets with `openssl rand -base64 32` and never reuse them between
      environments. Leave the `FEATURE_*` variables empty: the code's defaults (Topics,
      Explore and Stats on, Trending off) are the ones meant (docs/decisions.md). Never set `FEATURES_FROM_COOKIE` here; it's for
      local development and tests. (Deployed: Vercel, team `brooks-studio`, project `quire`,
      Frankfurt; all of the above set. The Supabase and Sentry integrations also added variables
      the app never reads, `POSTGRES_*`, `SUPABASE_JWT_SECRET`, `SUPABASE_SECRET_KEY` and the
      like; remove them so fewer secrets sit in the functions' environment.)
- [ ] In Supabase → Project Settings → JWT Signing Keys, switch the project to an asymmetric key
      (ECC or RSA) and move away from the legacy shared secret. Quire checks every request's
      session against the project's public key itself (`getClaims` in `src/middleware.ts` and
      `src/shared/lib/supabase/server.ts`), with no round trip to Auth; with the shared secret
      it has to ask Auth on every page, which works but is slower. Nothing in the app changes.
- [x] Point `quire.blog` at the host and confirm HTTPS works (HSTS is already sent). Cookies get
      their Secure flag from `NEXT_PUBLIC_SITE_URL` starting with `https:`. (Live, with HSTS,
      the content security policy and `/.well-known/security.txt` all answering.)
- [ ] Run `pnpm test:e2e` against the deployed site once (`E2E_BASE_URL=https://quire.blog`)
      with a throwaway account, to catch anything environment-specific. Expect the tests of
      hidden features (those using `testWith`) to fail there: they switch features on with a
      cookie that production ignores.

## 2. Email

- [x] Choose an SMTP provider (Resend, Postmark, Amazon SES, Mailgun…). Verify `quire.blog`
      with SPF, DKIM and DMARC. Set `SMTP_URL` and `EMAIL_FROM`. (Resend chosen, `quire.blog`
      verified, both variables set on the host, DMARC published.)
- [ ] DMARC is `p=none`, which only watches. Add a reporting address (`rua=mailto:…`), and once
      a few weeks of reports show nothing but Resend and iCloud sending as `quire.blog`, move to
      `p=quarantine`.
- [ ] Send Supabase Auth's sign-in codes through Brevo's free plan (300 a day), apart from
      Quire's own email on Resend's free plan (100 a day, kept to 90 by the sender's budget,
      docs/email.md). One account for both would let a busy evening of notifications stop
      sign-in codes until midnight UTC. Until now the codes went through Resend too. 1. Sign up at brevo.com (free plan). Under Senders, Domains & Dedicated IPs → Domains, add
      `quire.blog` and publish the records Brevo shows (a `brevo-code` TXT and DKIM). Keep
      the existing Resend records and DMARC as they are. 2. Under Senders, add the address Supabase sends codes from today (its SMTP settings show
      it; `hello@quire.blog` if unchanged). 3. Under SMTP & API → SMTP, generate an SMTP key (not an API key). 4. Supabase → Authentication → SMTP settings: host `smtp-relay.brevo.com`, port `465`,
      username the Brevo account's login email, password the SMTP key, the
      same sender address. Save. 5. Sign in on quire.blog from a private window: the code should arrive from
      that address. Look at the footer for a "Sent with Brevo" mark (unclear whether the
      free plan adds one to transactional mail) and check it lands in the inbox. 6. Leave `EMAIL_DAILY_LIMIT` unset on the host while on Resend's free plan; when the plan
      changes, set it a little under the new daily quota (or `0` for none).
- [ ] Send yourself one of each from production: a sign-in code, a new-post email, a digest,
      a replies email. Check they land in the inbox (not spam) in Gmail, iCloud and Outlook.
- [ ] Set up the provider's bounce and complaint webhooks. Today a hard bounce just fails and
      retries up to five times; the provider's suppression list stops repeat sends. If volume
      grows, handle bounces in the app (switch the setting off).

## 3. Scheduled jobs

Two endpoints need calling on a schedule, each with `Authorization: Bearer $CRON_SECRET`:

- `GET /api/push/dispatch` every minute (browser notifications for scheduled posts, retries).
- `GET /api/email/dispatch` every five minutes (new-post emails, digests, replies emails,
  retries, old notifications).

Vercel's crons run at most once a day on the free (Hobby) plan, so use Supabase's, which are
free. Checked against the local database; the secret sits in Supabase Vault, not in the job.

- [x] In Supabase → Database → Extensions, enable `pg_cron` and `pg_net`.
- [x] In the SQL editor, store the secret (the same value as `CRON_SECRET` on the host):

      ```sql
      select vault.create_secret('<CRON_SECRET>', 'cron_secret',
        'Bearer token for Quire''s cron endpoints');
      ```

- [x] Schedule both jobs:

      ```sql
      select cron.schedule('quire-push', '* * * * *', $$
        select net.http_get(
          'https://quire.blog/api/push/dispatch',
          headers => jsonb_build_object('Authorization', 'Bearer ' ||
            (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
          timeout_milliseconds => 30000
        );
      $$);
      select cron.schedule('quire-email', '*/5 * * * *', $$
        select net.http_get(
          'https://quire.blog/api/email/dispatch',
          headers => jsonb_build_object('Authorization', 'Bearer ' ||
            (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
          timeout_milliseconds => 60000
        );
      $$);
      ```

- [x] A few minutes later, check they answer 200:
      `select status_code, created from net._http_response order by created desc limit 5;`
      (and `cron.job_run_details` for the jobs themselves). Sentry's Crons page shows both once
      it's set up (§5). (Both run; every call of the last day answered 200.)

To change the secret later: `select vault.update_secret((select id from vault.secrets where
name = 'cron_secret'), '<new value>');`. On a paid Vercel plan, crons in `vercel.json` work
too (Vercel sends the header itself); use one or the other, not both.

## 4. Rate limits at the edge

The app limits search (60 a minute) per address, in memory, per instance. That stops one
misbehaving client; it doesn't stop a flood across instances. Add rules at the host's firewall (Vercel Firewall or Cloudflare):

- [ ] `/api/*` and server-action POSTs: a few hundred requests a minute per IP.
- [ ] `/login` and Supabase's `/auth/v1/otp`: sign-in code requests, about 10 an hour per IP.
      (Supabase also rate-limits emails per hour project-wide; raise `email_sent` there to match
      real traffic.)
- [ ] `/search` and `/@*/rss`: cheap to serve but easy to hammer; cap per IP.
- [ ] Turn on the host's bot protection / managed rules.
- [x] Switch on the bot check (Cloudflare Turnstile, free, invisible to most people). Anyone
      can ask for a sign-in code to any address, so a script could use the sign-in form to
      mail thousands of strangers, and the spam reports that follow would hurt Quire's sending
      reputation. Supabase's rate limits slow that; only a bot check stops it. It's built and
      off until it has keys:
  - [x] In the Cloudflare dashboard, Turnstile → Add widget: name "Quire", hostname
        `quire.blog`, mode Managed. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in the host's
        environment: the sign-in form then shows the check and sends its token. (Set for
        production and preview on 2026-11-07.)
  - [x] Supabase refuses to send a code without a good token: `[remotes.production.auth.captcha]`
        in `supabase/config.toml`, pushed with `supabase config push` while
        `TURNSTILE_SECRET_KEY` is in the shell (the file reads it with `env()`; the dashboard's
        Attack Protection page shows the result). The same push sets the redirect list, exact
        addresses only: the preview pattern its Supabase integration had added by hand also
        matched other Vercel teams' addresses, and previews sign in by code, which needs none.
  - [x] Set the same secret as `TURNSTILE_SECRET_KEY` in the host's environment: the contact
        form (`/contact`) checks its own tokens with Cloudflare. Without it the form has only
        its rate limit (5 an hour per address) and the hidden field.

## 5. Error monitoring

Sentry is wired in and off until it has a key. With a key, it reports server errors (pages,
actions, API routes, cron jobs), browser errors (the editor, menus, dialogs) and crashes of the
whole page, times a tenth of requests, and checks in from both cron jobs so a job that stops
running raises an alert. Browser reports go through `/monitoring` on Quire's own domain (ad
blockers can't hide them; the content security policy stays "self only").

Before anything leaves the server, `src/shared/lib/sentry-scrub.ts` removes email addresses,
cookies, auth headers, IP addresses, unsubscribe tokens and other keys from addresses, local
variables and request bodies. `tests/api/sentry.test.ts` checks that against the real SDK.
Session replay is off.

- [x] Create a Sentry account and a **Next.js** project. Pick the **EU data region** if the
      readers are mostly in Europe. The free plan covers 5,000 errors a month. (Done through
      the Vercel integration; check the project's region.)
- [x] Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (the same DSN) in the host's environment,
      and `NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` (`preview` for preview deployments).
      (The integration had set only `NEXT_PUBLIC_SENTRY_DSN`, so the server, the actions and
      both crons' check-ins reported nothing; the other two were added by hand on 2026-11-07 for
      production and preview, and production redeployed. The DSN is on `ingest.de.sentry.io`:
      the EU region.)
- [x] For readable stack traces: create an auth token (Settings → Auth Tokens, scope
      `project:releases`) and set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` for
      builds. Source maps are uploaded, then deleted from the deployment. (Set by the
      integration.)
- [ ] In Sentry → Settings → Security & Privacy, turn on "Data Scrubber" and "Use Default
      Scrubbers" too (a second net behind Quire's own scrubbing).
- [ ] Alerts:
  - [ ] Any new issue → email (and Slack, if used).
  - [ ] More than 10 events in 5 minutes → email (something broke for everyone).
  - [ ] Crons: `email-dispatch` and `push-dispatch` appear under Crons after their first run;
        turn on alerts for missed and failed check-ins.
- [ ] Feedback: Send feedback in the account menu appears once the DSN is set. What people send
      lands in Sentry → User Feedback, tagged with their account ID and language (look the
      account up in Supabase to reply). Turn on an alert for new feedback. Sentry keeps it 30 days
      on the free plan, 90 on paid ones; the Privacy page promises no more than 90.
- [ ] Deploy, then check it works: trigger one error (e.g. temporarily call a server action
      with bad input that throws) and see it arrive with no personal data in it.
- [ ] Also add the host's log drain (Vercel → Log Drains) so the JSON error lines are
      searchable alongside. (The integration left `SENTRY_VERCEL_LOG_DRAIN_URL` behind; confirm
      the drain itself exists under Log Drains.)

## 6. Backups

- [ ] Confirm daily backups are on in Supabase (Pro plan: daily, 7 days; PITR if you want
      point-in-time).
- [ ] Do one restore drill: restore yesterday's backup into a scratch project, run
      `supabase test db --remote=<its connection string>` against it (`pnpm test:db` checks
      the local database first), note how long it took. Repeat twice a year.
- [x] Photos aren't in the database backup. `.github/workflows/photo-backup.yml` copies both
      buckets (`images`, and `post-images` for Friends posts) every night to a separate store.
      Photos deleted since the last run are kept 30 days under `deleted/<date>/`, then removed,
      so an accident can be undone and a deleted account's photos still really go. Set up on
      2026-11-08, with Cloudflare R2:
  - [x] Create a bucket elsewhere. Cloudflare R2 (no download fees) or Backblaze B2; a private
        bucket, e.g. `quire-photos-backup`, and an API token that can read and write only it.
        It must not keep old versions, or purged photos linger as hidden ones: R2 doesn't; on
        B2 set the bucket's lifecycle to "Keep only the last version". Done: bucket
        `quire-photos-backup`, jurisdiction EU, Standard storage class (the free allowance
        covers Standard only, and Infrequent Access bills retrievals and 30 days minimum per
        object, which a nightly sync that deletes would pay again and again).
  - [x] In Supabase → Storage → S3 Connection: enable it, note the endpoint and region, and
        create an access key.
  - [x] In GitHub → Settings → Secrets and variables → Actions, add the **secrets**
        `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`,
        `PHOTO_BACKUP_ACCESS_KEY_ID`, `PHOTO_BACKUP_SECRET_ACCESS_KEY`, and the **variables**
        `SUPABASE_S3_ENDPOINT` (`https://<ref>.storage.supabase.co/storage/v1/s3`),
        `SUPABASE_S3_REGION`, `PHOTO_BACKUP_ENDPOINT` (for R2:
        `https://<account>.r2.cloudflarestorage.com`, or with `.eu.` before `r2` for a bucket
        with the EU jurisdiction, which answers on no other host), `PHOTO_BACKUP_PROVIDER`
        (`Cloudflare` for R2, `Other` otherwise) and, last, `PHOTO_BACKUP_BUCKET`, which
        switches it on.
  - [x] Actions → Photo backup → Run workflow, once by hand; check the Report step lists both
        buckets. Then it runs nightly. (The steps were tried against local Supabase storage:
        copy, a repeat run sending nothing, deleted photos moving aside, the purge keeping them
        through day 30 and removing them on day 31, and a byte-for-byte check.) The first run
        copied 57 photos (about 20 MB); the second sent nothing.
  - [ ] Include photos in the restore drill: copy a few back with
        `rclone copy backup:<bucket>/current/images/<user id> …` and open them.

## 7. Scale, when it comes

- [ ] Email volume: a post from a blog with thousands of followers means thousands of sends from
      one cron tick. The queue, batching (5 at a time) and retries are in place; when ticks start
      taking longer than the interval, move sending to a proper queue (Vercel Queues, or a
      worker reading `post_email_queue`), or raise the provider's rate and the batch size.
- [ ] Images: uploads are shrunk and stripped in the browser, but served straight from Supabase
      Storage. Put a CDN or Supabase's image transformations in front when bandwidth matters.
- [ ] Search: full-text search runs in Postgres; fine to hundreds of thousands of posts. Beyond
      that, a dedicated index.

## 8. Legal and policy pages

Quire hosts other people's writing and moderates it, so before opening sign-ups:

The pages exist (`/terms`, `/privacy`, `/rules`, `/impressum`), linked from sign-in, About and the menu,
written in plain English from what Quire actually does. They are in force from 2026-10-26, with
no draft notice; a detail still unknown in `operator.ts` is left out of the text, not shown as
a blank, and appears as soon as it's filled in.

The texts exist in English and German (`src/features/legal/texts/`); the other interface
languages read the English with a note.

- [ ] Fill in what's still null in `src/features/legal/operator.ts`: the postal address, and
      how transfers outside the EU are covered (where data is stored is set: Supabase in
      Frankfurt, and the host runs in Frankfurt too; check Sentry's region). The email provider
      (Resend) and the photo backup store (Cloudflare R2, §6) are filled in. Until then the
      Privacy page names none of the rest, which is a gap: the first real emails have gone out
      already, so the address and the transfers are the ones to settle now.
- [ ] The date in `effective` is also the Terms' version: accounts record which one they
      accepted, and changing the date asks everyone to accept again (a bar on every page, nothing
      blocked). Ask the lawyer whether it should block instead, and what applies to someone who
      never accepts.
- [ ] Have a lawyer (or a vetted generator) review all eight texts (both languages); if they
      change, move `effective` to the new date. For the Impressum, ask whether a phone number or a second way to
      reach you is needed besides email, and whether Quire's own posts make § 18 (2) MStV apply.
      Ask whether 16- and 17-year-olds can agree to the Terms on their own, and whether German
      writers need their own Impressum on their blog (a per-blog Impressum field is the likely
      answer; not built yet).
- [ ] Set up the three mailboxes the pages name, all forwarding to the one inbox that is
      actually read: `hello@` (questions, appeals, the DSA contact point for users), `abuse@`
      (reports from outside the app, the DSA contact point for authorities,
      `/.well-known/security.txt`) and `privacy@` (data requests). The Impressum's own address
      (`official@kylebrooks.me`) also receives the contact form (`/contact`). Appeals get a
      human answer. (`quire.blog`'s mail is at iCloud; send a test to each of the three and see
      it arrive.)
- [ ] **Quire is invite-only for now** (`INVITE_ONLY = true` in operator.ts): a new account
      needs someone's invite link (a secret one: 7 days, 20 joins, remade from the Invite friends
      dialog); the welcome step and the sign-in page say so. Open sign-ups only once the
      Impressum has a postal address (a forwarding address service or the home address: decide,
      then fill in `address`), and then with the two switches together: `INVITE_ONLY = false`,
      `enable_signup = true` under `[auth]` in `supabase/config.toml`, pushed with
      `supabase config push` (Topics, Explore and Stats are on already). Your own first link: sign in, Invite
      friends, copy.
- [ ] Keep the Privacy page in step with the code: retention (notifications 30 days,
      moderators' notices a year, views linked to a reader 90 days and kept as counts 400,
      backups 7 days on Supabase Pro, deleted photos 30 days in the photo backup), cookies
      (session, `quire-locale`, `theme`, `quire-tz`, `quire-handle`, `quire-invite`), the
      processors, and the embed providers (loaded on a tap only).
- [ ] Paperwork outside the app: data processing agreements with Vercel, Supabase, Sentry,
      Cloudflare, the email provider and the backup store; a record of processing activities;
      a plan for data breaches (72 hours to report); a plan for the worst content (child abuse
      material, terrorism, threats to life), including the DSA's duty to tell the authorities
      (Art. 18).

## 9. First week

- [x] Create Quire's own account, before anyone else signs up: sign in with an address you
      keep (say `team@quire.blog`), finish the welcome step with any handle, then in Supabase's
      SQL editor run `select public.make_official(id) from profiles where handle = '<it>';`. It
      becomes @quire with the Official mark, and every account follows it from then on (any
      that already exist are added). Post updates there: they reach the feed and the bell, not
      email or browser notifications. (@quire exists.)
- [x] Make yourself a moderator: `insert into public.moderators (user_id) values ('<your id>')`.
- [ ] Watch `/moderation`, the error alerts and the email provider's dashboard daily.
- [ ] Check `pnpm audit --prod` and Dependabot weekly; update Next.js on its patch releases.
- [ ] Supabase → Advisors → Security: pin `search_path` on the 25 functions it lists (one
      migration, `set search_path = ''` on each with schema-qualified names inside). The rest of
      its warnings are expected: the functions `anon` may call are lookups or return only
      counts, and the password and MFA rules don't apply to sign-in by code. It should show no
      errors: `topic_stats` reads as the reader since 2026-11-10.
