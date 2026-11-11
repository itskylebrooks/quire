# Moderation

## Who moderates

Moderators are listed in the `moderators` table, and only the dashboard (service role) can
change it. To make someone a moderator, run this in Supabase Studio's SQL editor:

```sql
insert into moderators (user_id, role)
select id, 'moderator' from profiles where handle = 'their-handle';
```

The role is `moderator` or `admin`. Only an admin can suspend another moderator. Moderators see
**Moderation** in their account menu, with a count of open reports.

## What moderators can do

Everything is recorded in the moderation log (`moderation_actions`), including who acted and why.

- **Hide a post.** Readers stop seeing it everywhere: feeds, search, RSS, its link. The author still
  sees it, with the moderator's reason, until a moderator restores it.
- **Remove a comment.** Its text is blanked for everyone and kept in the log, so restoring brings
  it back exactly.
- **Remove a message.** A reported direct message, the same way: the queue shows that message and
  its sender, never the rest of the conversation (moderators can't open threads). Its text is
  blanked for both people and kept in the log, and the sender gets the statement of reasons.
- **Suspend an account** for 1, 7 or 30 days, or until lifted. A suspended account can still sign
  in, read, export its data or delete itself. It can't publish, comment, react, follow, recommend,
  report or edit its profile. Its blog and posts are hidden, and its comments show without their
  text.
- **Take a post out of Trending and Topics** (the Ranking tab, which shows Trending's top
  thirty with each score in its parts: views, reads, reactions, comments, recommendations, age).
  The post stays on the blog, in Following, in search and at its address, and the writer isn't
  told; for rings of accounts and the like. It can be put back the same way.
- **Dismiss reports** when they're unfounded. Anything that was hidden automatically because of
  those reports comes back.

Hiding, removing and suspending are statements of reasons (Digital Services Act, Art. 17): the
dialog asks which Content rule was broken and why, the database refuses a restriction without a
reason, and the person affected gets a notification from "Quire" (moderators aren't named) with
the rule, the reason and the appeal address (`hello@`). The post's own page and the suspension
bar repeat them. Restoring, dismissing and lifting need no reason (the note goes to the log).

Everyone who reported something is told the outcome when a moderator decides: acted on, or
found in order (Art. 16). "Illegal content" is a report reason of its own: it needs a few words
on why and a good-faith confirmation.

## Automatic protection

- **Hiding after reports.** When three different established accounts (older than two days, not
  suspended) report the same post or comment, it's hidden until a moderator looks. Moderators' own
  content is exempt.
- **Limits per hour**, tighter for accounts younger than a day:

  | Action          | New account | Others |
  | --------------- | ----------- | ------ |
  | Comments        | 10          | 60     |
  | Messages        | 30          | 300    |
  | Reactions       | 60          | 300    |
  | Follows         | 30          | 200    |
  | Recommendations | 10          | 60     |

- **Publishing:** at most 3 new posts a day for accounts younger than a day, otherwise 20.
- **Reports:** at most 20 a day per person.
- **New accounts wait for Explore and Topics.** Posts from accounts younger than three days
  don't appear in Topics (Home's tab and each topic's page), Explore's post search, suggested
  blogs or Trending (`is_settled`). They are on the writer's page and in followers' feeds from
  the start, and blog search finds the account by name, so friends can.

## The automatic link check

Fixed rules, no AI, and nothing about what the words mean: only links are looked at. A post or
comment that fails is **held**: hidden until a moderator looks, exactly like content hidden
after reports, and its writer gets a notice that says the automatic check flagged a link to
which site. A profile that fails goes to the queue as it is (a page can't be held). Moderators'
and Quire's own content is never held, and neither is anything a moderator already looked at
since it last changed.

| Check                                | Applies to                | When                                                                  |
| ------------------------------------ | ------------------------- | --------------------------------------------------------------------- |
| On Google's list of unsafe sites     | posts, comments, profiles | Web Risk lists it (phishing, malware, unwanted software)              |
| Site on the blocklist                | posts, comments, profiles | moderators blocked the site (or a parent domain)                      |
| Short link from a new account        | posts, comments, profiles | bit.ly, t.co and the like, from an account under two days old         |
| Link in a comment from a new account | comments                  | any link, from an account under two days old                          |
| Same site in several comments today  | comments                  | the writer already linked that site in three comments in the last day |

What it found shows in the **Reports** tab beside readers' reports, as "Automatic check" with
the link as plain text (not clickable, on purpose). **Restore** or **Nothing wrong** brings the
item back and closes the flags; hiding or removing it works as for any report.

**Blocked sites** (a tab of its own): type a domain (`example.com`, `www.` and a whole link
work too) and an optional note for other moderators. A domain covers its subdomains. Only what's
written from then on is checked against it.

**When it runs.** Triggers queue every post when it goes out and whenever its words change,
every comment when written or edited, and a profile when its links change
(`screening_queue`). The app checks right away in the same request, before followers are
notified; the push cron (every minute) sweeps up whatever no request checked, such as content
written straight through the API, imports, or a check that failed.

**Web Risk.** Set `WEB_RISK_API_KEY` (a Google Cloud project with the Web Risk API on and a
billing account; the first 100,000 lookups a month are free, then $0.50 per 1,000). Only the
link goes to Google. Each link is looked up once: a threat is kept until Google's expiry, a clean
answer for a day (`link_verdicts`). Lookups are counted per month (`link_check_usage`) and stop
at `WEB_RISK_MONTHLY_LIMIT` (90,000 when unset), so the free tier is never passed; after that
links get only the rules above until the month turns. Without the key, the rules and the
blocklist still run.

Direct messages aren't checked: they're between friends only, they're private, and reports
already work there.

## Reading history

A view is one row per reader, post and day. For 90 days it says who (signed in: the account;
signed out: a keyed hash), so For you can lower what's been read. `forget_old_views`, run by the
email dispatch job, then replaces the reader's key with a random one and, after 400 days, drops
the row. Stats count rows for up to a year, so nothing they show changes; the totals on each post
never do.

These limits are set in the database (`guard_activity`, `guard_publishing`; the moderation part
of `supabase/migrations/20261010000000_baseline.sql` and any later changes). Clients can't set dates or states on anything they add, so the limits can't be
dodged by backdating.
