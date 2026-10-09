# Quire Pro — a draft

A paid plan for writers who want more from their blog. **Nothing in it buys reach:** no
promotion, no boosts, no placement in feeds, no badges on posts or profiles. Readers can't tell
who pays. Pro only extends what a writer can do with their own blog.

This is a proposal to think about, not a plan to build yet. Nothing here exists in the app.

## What stays free

Everything Quire does today stays free, for everyone: writing and publishing without limits,
the blog with sections and links, topics, feeds, comments and reactions, email to followers,
the weekly digest, browser notifications, stats for the last 12 months, import, export.

## What Pro would add

| Area       | Free today                   | Pro                                                                                                                                                                            |
| ---------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Address    | `quire.blog/@handle`         | **Your own domain** (`journal.example.com`), with HTTPS handled                                                                                                                |
| Look       | Quire's theme, light or dark | **Blog appearance**: accent color, heading and text font pairs, a header image, a custom footer line                                                                           |
| Structure  | 10 sections, 10 menu links   | 30 sections and links; **series** (ordered collections with their own page and "next/previous" on posts)                                                                       |
| Stats      | 12 months, totals per post   | **Full history**, where readers come from (referrers, search, email, Quire feeds), per-post pages with daily charts, CSV export                                                |
| Email      | New-post emails to followers | **Email subscribers without a Quire account** (a subscribe box on the blog, double opt-in, their own unsubscribe), a short note at the top of each new-post email, a test send |
| Scheduling | Schedule a post              | A **calendar view** of scheduled and published posts                                                                                                                           |
| Writing    | The editor                   | **Footnotes** and **version history** (restore an earlier save)                                                                                                                |
| Reading    | Public posts                 | **Members-only posts**: readable by followers only, or by email subscribers only (still no paywall to readers; this is about audience, not money)                              |
| Account    | One blog                     | **Up to three blogs** on one account (a second handle for a separate project)                                                                                                  |

Everything on the right is work a writer does, or a setting on their own blog. None of it
changes how often anyone else sees them.

## How it would look

**Settings → Pro** is the only place it appears, as one more section:

- Not subscribed: a short description, the table above in plain words, the price, and one
  button, **Start Pro**. No banner anywhere else; no countdowns or "upgrade" nags.
- Subscribed: "Pro, renews on 3 November", a **Manage** button (Stripe's billing portal:
  change card, cancel), and nothing else.

**Where locked features live**, they stay visible but quiet: the field or switch is there,
with a small lock icon and "Pro" after its label, and a one-line note under it ("Your own
domain is part of Pro") linking to Settings → Pro. Nothing jumps out or interrupts. For
example, in the publish panel the Series picker shows with the lock; in Stats, periods beyond
12 months are listed but locked; in Settings, "Appearance" gains the blog options under a
lock.

**Readers see nothing.** No badge on the profile, no mark on posts, no "Pro" in search or
feeds. A Pro blog on its own domain still shows "on Quire" discreetly in its footer unless the
writer turns it off (that switch is also Pro).

**Lapsing** is gentle: a cancelled plan keeps Pro until the paid period ends. After that the
custom domain redirects to `quire.blog/@handle` for 90 days, appearance falls back to the
standard theme (the choices are kept, in case they come back), extra sections stay readable
but new ones can't be added, and email subscribers keep getting a monthly digest of new posts
rather than being dropped.

## Price

One plan. Monthly or yearly (two months free), in the person's currency. Teachers, students
and non-profits: write in, and it's free. Deciding the number needs real costs, mainly email
and custom-domain certificates; a first guess is in the range of similar writing tools, about
€6 a month or €60 a year.

## How it would be built

- **Payments:** Stripe Checkout for sign-up and Stripe's billing portal for changes, with a
  webhook writing to a `subscriptions` table (`user_id`, `status`, `current_period_end`,
  `stripe_customer_id`). The app never sees card details. This is ordinary Stripe Billing, not
  Stripe Connect: Quire is the only seller, so no payouts or identity checks.
- **Entitlement:** one database function, `is_pro(user_id)` (status active or in its grace
  period), used by the row-level policies and functions that enforce each limit, so a client
  can never give itself Pro by changing the UI. Limits that are numbers today (10 sections)
  become `case when is_pro(...) then 30 else 10 end`.
- **Custom domains:** a `custom_domains` table (`user_id`, `hostname`, `verified_at`), DNS
  verification by TXT record, and the host's wildcard/custom-domain support (on Vercel, the
  Domains API). Middleware maps a verified hostname to the blog.
- **Email subscribers:** an `email_subscribers` table separate from accounts (email,
  blog, confirmed_at, unsubscribe token), fed into the existing `post_email_queue` as
  recipients without a `user_id`.
- **Order of work**, if it goes ahead: subscriptions and the settings page first (so the rest
  has something to check), then stats history and series (cheap, all inside the database),
  then appearance, then custom domains, then email subscribers (the biggest piece, and the
  one with deliverability consequences).

## Open questions

- Should **email subscribers without accounts** be Pro, or free with a cap (say 100
  subscribers free)? A cap grows writers into Pro naturally; locking it entirely may hold
  small blogs back.
- **Several blogs per account** could also be free with a limit of two. Worth deciding by
  how much moderation complexity extra handles add.
- Whether **members-only posts** belong here at all, or wait for a later "readers support
  writers" phase (tips, paid subscriptions to a writer), which is a different product with
  different legal work.
