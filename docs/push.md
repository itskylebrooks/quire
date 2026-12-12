# Browser notifications (Web Push)

Quire is installable (a PWA) and can send notifications to people's devices, even when it isn't
open. On iPhone and iPad this works once Quire is added to the Home Screen (iOS 16.4+).

## How it works

1. In **Settings → Notifications**, someone turns on notifications on this device (and picks
   the kinds in the Push column). The browser asks permission
   and gives the device a push address, which Quire stores (`push_subscriptions`). Only
   browsers' own push services are accepted (Google, Mozilla, Microsoft, Apple), so the server
   never sends anything elsewhere.
2. Every notification row the database creates (follows, comments, mentions, moderation
   notices…) waits in an outbox (`notifications.pushed_at` is null).
3. The sender (`src/features/push/dispatch.ts`) claims what's due, once, and pushes a short
   message ("@tomas replied to your comment on “…”", never the comment itself) to the
   recipient's devices, for the kinds they chose, in the recipient's language. Moderation
   notices always go. A direct message is one notice per conversation while it stays unread
   ("Mira sent you a message", never the words), read when the thread is opened; the bell never
   shows it. Devices the push
   service no longer knows are removed. Anything already read or more than an hour old is
   skipped.
4. The service worker (`public/sw.js`) shows it; tapping it opens the page.

The sender runs right after any request that creates notifications. Scheduled ones (a new
post going live later) and retries need a cron:

## Setup

1. Generate keys for each environment: `pnpm dlx web-push generate-vapid-keys`. Set
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` address) and
   `CRON_SECRET` (any long random string). Keep the same key pair for good: changing it
   invalidates every device's subscription.
2. Call `GET /api/push/dispatch` every minute with `Authorization: Bearer $CRON_SECRET`.
   docs/deploying.md §3 has the setup (Supabase's `pg_cron`, free, with the secret in Vault; or
   Vercel crons on a paid plan), together with the email job.
3. Everything else (the manifest, icons, service worker) ships with the app. Regenerate the
   icons with `pnpm icons`.

Push needs HTTPS (localhost is fine for development).
