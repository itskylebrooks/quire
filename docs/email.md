# Email: new posts and weekly digests

Besides sign-in codes (sent by Supabase Auth), Quire sends four kinds of email of its own, in
each recipient's language, and only to accounts that finished signing up: there is no
subscribing to a blog by email without one (docs/decisions.md), and an account still on its
sign-up handle (`user-<16 hex>`, made as soon as someone asks for a code to the address) gets
nothing. Readers without an account have the blog's RSS feed.

- **New posts**: one email per post from a blog someone follows, when the post goes live.
- **Weekly digest**, Monday mornings (08:00 UTC): the week's new posts from followed blogs
  (up to ten) and/or the week's trending posts (up to five).
- **Replies**, at most once a day: comments, replies and mentions that weren't read in the app
  within a quarter of an hour.
- **Messages**, off unless turned on, at most once an hour: which friends sent messages that
  weren't read within a quarter of an hour (who, never what), one notice per conversation
  while it stays unread.

## Who gets what

Preferences are private (`account_settings`, readable and writable only by their owner):

| Setting                             | Default                                            | Where                    |
| ----------------------------------- | -------------------------------------------------- | ------------------------ |
| New-post emails                     | On for new accounts (off for accounts from before) | Settings → Notifications |
| Digest: followed blogs              | Off                                                | Settings → Notifications |
| Digest: trending                    | Off                                                | Settings → Notifications |
| Replies email: comments and replies | On for new accounts (off for accounts from before) | Settings → Notifications |
| Replies email: mentions             | As comments were when this was split off           | Settings → Notifications |
| Messages email                      | Off                                                | Settings → Notifications |

Friends posts reach only followers on the writer's friends list. Nothing is sent from or to
anyone who blocked the other, to suspended accounts, or for posts that were taken back (a
scheduled post returned to draft). Nobody gets more than ten new-post emails a day; beyond
that, the digest has them.

## The daily budget

All of these come out of one budget a day (UTC, as providers count their daily quotas):
`EMAIL_DAILY_LIMIT`, 90 when unset, which fits Resend's free plan (100 a day) with room for the
contact form; `0` means no budget. The sender takes from it before claiming anything
(`take_email_budget`) and gives back what it didn't send (`give_back_email_budget`), so a busy
day stops at the budget instead of at the provider, where sends would fail. Replies and
messages emails go first, then new posts, then digests. Whatever doesn't fit waits: new-post
emails for the next day (more than two days late, they're dropped), replies, messages and
digests for the next run with budget left.

Sign-in codes don't count: Supabase Auth sends them through its own SMTP settings, on a
separate provider (Brevo), so notification mail can never use up the quota that signing in
needs. Raise the budget with the provider's plan.

## How it works

1. When a post goes live (published, or a scheduled post reaching its time), the database
   queues one row per follower who wants it (`post_email_queue`, readable by the server only).
   Moving or withdrawing a scheduled post moves or withdraws its emails.
2. The sender (`src/features/email/dispatch.ts`) claims what's due, once
   (`claim_post_emails`, `FOR UPDATE SKIP LOCKED`), checks everything again at sending time
   (still public, still followed, still wanted, no block since, under the daily cap), and
   sends through SMTP. Then it claims digests that are due (`claim_digests`, which also
   schedules the next one) and sends those with something in them.
3. It runs right after a post is published (`emailSoon`, after the response), and on a cron
   for scheduled posts, digests, replies and messages emails and anything missed.
4. A send that fails goes back in the queue (`release_post_emails`): 10, 20, 40 and 80 minutes
   later, then a fifth and last try. A digest that fails is retried within half an hour, and so
   is a replies email (`release_activity_emails`), once: a second failure that day gives it up
   until the next one.

Every email is a whole HTML document in the recipient's language (title, character set, a
hidden preview line for the inbox list, dark colors for mail apps in dark mode), and never links
alone: a post without an excerpt gets a sentence instead. Every email carries a footer saying why it came, a link to Email settings, an unsubscribe link
to a page that asks before changing anything (so link scanners can't unsubscribe anyone), and
`List-Unsubscribe` / `List-Unsubscribe-Post` headers for mail apps' one-click unsubscribe
(RFC 8058, `POST /api/email/unsubscribe`). Unsubscribe links are signed with an HMAC per
person and scope (one blog, all new-post emails, or the digest) and work without signing in.

## Setup

1. Any SMTP service works (Resend, Postmark, Amazon SES, Mailgun…). Verify the sending domain
   (SPF, DKIM, DMARC) with the provider, then set:
   - `SMTP_URL`, e.g. `smtps://resend:<API key>@smtp.resend.com:465`
   - `EMAIL_FROM`, e.g. `Quire <hello@quire.blog>`
   - `EMAIL_SECRET`: any long random string (signs unsubscribe links; changing it breaks links
     in emails already sent). Falls back to `SUPABASE_SERVICE_ROLE_KEY`.
   - `NEXT_PUBLIC_SITE_URL`: links in emails point here.
2. Call `GET /api/email/dispatch` every five minutes with `Authorization: Bearer $CRON_SECRET`
   (the same secret as the push cron; docs/launch.md §3 has the setup for both).
   - `EMAIL_DAILY_LIMIT` (optional): the daily budget above. Unset is 90, for Resend's free
     plan; set it to the plan's daily quota less a little when that changes, or `0` for none.
3. Send Supabase Auth's sign-in codes through a second provider (Supabase dashboard →
   Authentication → SMTP), with the same verified domain: Quire uses Brevo's free plan
   (`smtp-relay.brevo.com`, port 465, the Brevo login as user and an SMTP key as password).
   One provider for both would let a busy day of notifications use up the quota sign-in needs.

Without `SMTP_URL`, nothing is sent and the queue simply drains when it's configured (emails
more than two days late are dropped rather than sent stale).

## Locally

`supabase/config.toml` exposes Mailpit's SMTP port, so `.env.local` uses
`SMTP_URL=smtp://127.0.0.1:54325`. Every email (sign-in codes included) shows up at
http://127.0.0.1:54324. To send what's due by hand:

```sh
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/email/dispatch
```
