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

The people affected get a notification from "Quire" (moderators aren't named) with the reason.

## Automatic protection

- **Hiding after reports.** When three different established accounts (older than two days, not
  suspended) report the same post or comment, it's hidden until a moderator looks. Moderators' own
  content is exempt.
- **Limits per hour**, tighter for accounts younger than a day:

  | Action          | New account | Others |
  | --------------- | ----------- | ------ |
  | Comments        | 10          | 60     |
  | Reactions       | 60          | 300    |
  | Follows         | 30          | 200    |
  | Recommendations | 10          | 60     |

- **Publishing:** at most 3 new posts a day for accounts younger than a day, otherwise 20.
- **Reports:** at most 20 a day per person.

These limits are set in the database (`guard_activity`, `guard_publishing`; the moderation part
of `supabase/migrations/20261010000000_baseline.sql` and any later changes). Clients can't set dates or states on anything they add, so the limits can't be
dodged by backdating.
