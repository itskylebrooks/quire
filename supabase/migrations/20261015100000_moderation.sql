-- Moderation: moderators and an audit log, hiding posts and removing comments (reversibly),
-- suspensions, automatic hiding after several reports, and limits for new accounts.

-- Clients only ever choose content, never dates or states: without this, a backdated
-- created_at would slip past every "per hour" or "per day" limit below.
revoke insert on public.comments from anon, authenticated;
grant insert (post_id, author_id, parent_id, body) on public.comments to authenticated;
revoke insert, update on public.reactions from anon, authenticated;
grant insert (post_id, user_id, emoji) on public.reactions to authenticated;
revoke insert, update on public.follows from anon, authenticated;
grant insert (follower_id, followee_id) on public.follows to authenticated;
revoke insert on public.reports from anon, authenticated;
grant insert (reporter_id, target_type, target_id, reason, details) on public.reports to authenticated;

-- Moderators ---------------------------------------------------------------------

create table public.moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null default 'moderator' check (role in ('moderator', 'admin')),
  created_at timestamptz not null default now()
);

-- Managed in the dashboard (service role) only.
alter table public.moderators enable row level security;

create function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()));
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.moderators where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

grant execute on function public.is_moderator() to authenticated;

-- Every decision, kept. Removed comment text lives here (snapshot) so it can be restored.
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  moderator_id uuid references public.profiles (id) on delete set null, -- null: automatic
  action text not null check (action in (
    'hide_post', 'restore_post', 'remove_comment', 'restore_comment',
    'suspend', 'unsuspend', 'dismiss', 'auto_hide'
  )),
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id text not null,
  reason text not null default '' check (char_length(reason) <= 500),
  snapshot jsonb,
  created_at timestamptz not null default now()
);

create index moderation_actions_recent on public.moderation_actions (created_at desc);
create index moderation_actions_by_target on public.moderation_actions (target_type, target_id, created_at desc);

alter table public.moderation_actions enable row level security;
create policy "moderators read the log" on public.moderation_actions for select
  using (public.is_moderator());

-- Moderators see every report; reporters still see their own.
create policy "moderators read reports" on public.reports for select
  using (public.is_moderator());

-- Suspensions ----------------------------------------------------------------------

create table public.suspensions (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  until timestamptz, -- null: until lifted
  reason text not null default '' check (char_length(reason) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.suspensions enable row level security;
-- You can see your own suspension (and why); moderators work through functions.
create policy "users see their suspension" on public.suspensions for select
  using ((select auth.uid()) = profile_id);
create policy "moderators read suspensions" on public.suspensions for select
  using (public.is_moderator());

create function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.suspensions
    where profile_id = p_user and (until is null or until > now())
  );
$$;

-- Content states ----------------------------------------------------------------------

-- visible: normal. pending: hidden automatically after reports, awaiting review.
-- removed: hidden by a moderator. Clients can't write these (column grants).
alter table public.posts add column moderation text not null default 'visible'
  check (moderation in ('visible', 'pending', 'removed'));
alter table public.posts add column moderation_reason text not null default ''
  check (char_length(moderation_reason) <= 500);

alter table public.comments add column moderation text not null default 'visible'
  check (moderation in ('visible', 'pending', 'removed'));

-- A moderated comment's text is blanked (kept in the log), like a deleted one.
alter table public.comments drop constraint comments_body_check;
alter table public.comments add constraint comments_body_check
  check (deleted_at is not null or moderation <> 'visible' or char_length(btrim(body)) between 1 and 5000);

-- Readers only see posts that are visible and whose authors aren't suspended. Everything that
-- lists or opens posts (feeds, search, RSS, comments, reactions, reposts) goes through these.
create or replace function public.post_is_listed(p public.posts) returns boolean
language sql stable as $$
  select (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now()))
    and p.moderation = 'visible'
    and not public.is_suspended(p.author_id);
$$;

create or replace function public.post_is_open(p public.posts) returns boolean
language sql stable as $$
  select public.post_is_listed(p)
    or (p.status = 'hidden' and p.moderation = 'visible' and not public.is_suspended(p.author_id));
$$;

-- A moderated comment can't be edited back, replied to or liked.
drop policy "authors edit their comments" on public.comments;
create policy "authors edit their comments" on public.comments for update
  using ((select auth.uid()) = author_id and deleted_at is null and moderation = 'visible')
  with check ((select auth.uid()) = author_id);

drop policy "users like as themselves" on public.comment_likes;
create policy "users like as themselves" on public.comment_likes for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.comments c
      where c.id = comment_id and c.deleted_at is null and c.moderation = 'visible'
    )
  );

create or replace function public.check_comment_parent() returns trigger
language plpgsql as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.comments where id = new.parent_id;
  if not found or parent.post_id <> new.post_id or parent.deleted_at is not null
     or parent.moderation <> 'visible' then
    raise exception 'A reply must be on the same post as a comment that still exists';
  end if;
  if parent.parent_id is not null then
    new.parent_id := parent.parent_id;
  end if;
  return new;
end;
$$;

-- Notices to the people affected (no moderator is named) ----------------------------

create function public.notify_moderation(
  p_recipient uuid,
  p_kind text,
  p_post uuid,
  p_comment bigint,
  p_reason text
) returns void
language sql security definer set search_path = '' as $$
  -- The actor is the recipient: moderators act as "Quire", not as themselves.
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, data)
  select p_recipient, p_recipient, p_kind, p_post, p_comment,
    jsonb_build_object('reason', left(coalesce(p_reason, ''), 500))
  where p_recipient is not null;
$$;

revoke execute on function public.notify_moderation(uuid, text, uuid, bigint, text) from public, anon, authenticated;

-- Moderator actions (each checks the caller) ------------------------------------------

create function public.require_moderator() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
end;
$$;

-- Close the open reports about something, as resolved (acted on) or dismissed.
create function public.close_reports(p_type text, p_id text, p_status text) returns void
language sql security definer set search_path = '' as $$
  update public.reports set status = p_status
  where target_type = p_type and target_id = p_id and status = 'open';
$$;

revoke execute on function public.close_reports(text, text, text) from public, anon, authenticated;

create function public.moderate_post(p_post uuid, p_hide boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_state text;
  author uuid;
  why text := left(coalesce(p_reason, ''), 500);
begin
  perform public.require_moderator();
  select moderation, author_id into current_state, author from public.posts
  where id = p_post for update;
  if not found then
    raise exception 'No such post';
  end if;
  if p_hide then
    update public.posts set moderation = 'removed', moderation_reason = why where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'hide_post', 'post', p_post::text, why);
    perform public.close_reports('post', p_post::text, 'resolved');
    if current_state <> 'removed' then
      perform public.notify_moderation(author, 'post_hidden', p_post, null, why);
    end if;
  elsif current_state = 'visible' then
    -- Nothing to restore: this just clears the reports.
    perform public.close_reports('post', p_post::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'post', p_post::text, why);
  else
    update public.posts set moderation = 'visible', moderation_reason = '' where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'restore_post', 'post', p_post::text, why);
    perform public.close_reports('post', p_post::text, 'dismissed');
    perform public.notify_moderation(author, 'post_restored', p_post, null, why);
  end if;
end;
$$;

-- Blank a comment, keeping its text in the log so it can be restored.
create function public.take_down_comment(
  p_comment bigint, p_state text, p_moderator uuid, p_action text, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment for update;
  if not found then
    raise exception 'No such comment';
  end if;
  if c.moderation = 'visible' then
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500),
            jsonb_build_object('body', c.body));
    update public.comments set moderation = p_state, body = '' where id = p_comment;
    delete from public.comment_likes where comment_id = p_comment;
  elsif c.moderation <> p_state then
    -- pending -> removed: the text is already in the log.
    update public.comments set moderation = p_state where id = p_comment;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  end if;
  return c.author_id;
end;
$$;

revoke execute on function public.take_down_comment(bigint, text, uuid, text, text) from public, anon, authenticated;

create function public.moderate_comment(p_comment bigint, p_remove boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
  saved jsonb;
begin
  perform public.require_moderator();
  select * into c from public.comments where id = p_comment;
  if not found then
    raise exception 'No such comment';
  end if;
  if p_remove then
    perform public.take_down_comment(p_comment, 'removed', (select auth.uid()), 'remove_comment', p_reason);
    perform public.close_reports('comment', p_comment::text, 'resolved');
    if c.moderation <> 'removed' then
      perform public.notify_moderation(c.author_id, 'comment_removed', c.post_id, p_comment, p_reason);
    end if;
    return;
  end if;
  if c.moderation = 'visible' then
    -- Nothing to restore: this just clears the reports.
    perform public.close_reports('comment', p_comment::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
    return;
  end if;
  select snapshot into saved from public.moderation_actions
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body'
  order by created_at desc limit 1;
  update public.comments
  set moderation = 'visible', body = coalesce(saved ->> 'body', '')
  where id = p_comment;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'restore_comment', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  perform public.close_reports('comment', p_comment::text, 'dismissed');
  perform public.notify_moderation(c.author_id, 'comment_restored', c.post_id, p_comment, p_reason);
end;
$$;

create function public.suspend_account(p_user uuid, p_until timestamptz, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot suspend yourself';
  end if;
  -- Moderators answer to admins: only an admin can suspend one.
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can suspend moderators' using errcode = '42501';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'A suspension must end in the future';
  end if;
  insert into public.suspensions (profile_id, until, reason, created_by)
  values (p_user, p_until, left(coalesce(p_reason, ''), 500), (select auth.uid()))
  on conflict (profile_id) do update
    set until = excluded.until, reason = excluded.reason,
        created_by = excluded.created_by, created_at = now();
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
  values ((select auth.uid()), 'suspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500),
          jsonb_build_object('until', p_until));
  perform public.close_reports('profile', p_user::text, 'resolved');
  perform public.notify_moderation(p_user, 'account_suspended', null, null, p_reason);
end;
$$;

create function public.unsuspend_account(p_user uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  delete from public.suspensions where profile_id = p_user;
  if not found then
    return;
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'unsuspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500));
  perform public.notify_moderation(p_user, 'account_restored', null, null, p_reason);
end;
$$;

create function public.dismiss_reports(p_type text, p_id text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_type not in ('post', 'comment', 'profile') then
    raise exception 'Unknown target';
  end if;
  perform public.close_reports(p_type, p_id, 'dismissed');
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'dismiss', p_type, p_id, left(coalesce(p_reason, ''), 500));
end;
$$;

revoke execute on function public.moderate_post(uuid, boolean, text) from public, anon;
revoke execute on function public.moderate_comment(bigint, boolean, text) from public, anon;
revoke execute on function public.suspend_account(uuid, timestamptz, text) from public, anon;
revoke execute on function public.unsuspend_account(uuid, text) from public, anon;
revoke execute on function public.dismiss_reports(text, text, text) from public, anon;
grant execute on function public.moderate_post(uuid, boolean, text) to authenticated;
grant execute on function public.moderate_comment(bigint, boolean, text) to authenticated;
grant execute on function public.suspend_account(uuid, timestamptz, text) to authenticated;
grant execute on function public.unsuspend_account(uuid, text) to authenticated;
grant execute on function public.dismiss_reports(text, text, text) to authenticated;

-- The queue: open reports grouped by what they're about, most reported first.
create function public.moderation_queue(p_limit int default 50)
returns table (
  target_type text,
  target_id text,
  reports int,
  reasons text[],
  details text[],
  first_at timestamptz,
  last_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  select r.target_type, r.target_id, count(*)::int,
    array_agg(distinct r.reason),
    (array_agg(r.details order by r.created_at desc) filter (where r.details <> ''))[1:5],
    min(r.created_at), max(r.created_at)
  from public.reports r
  where r.status = 'open'
  group by r.target_type, r.target_id
  order by count(*) desc, max(r.created_at) desc
  limit least(greatest(p_limit, 1), 200);
end;
$$;

revoke execute on function public.moderation_queue(int) from public, anon;
grant execute on function public.moderation_queue(int) to authenticated;

-- Automatic hiding ----------------------------------------------------------------------

-- Three different established accounts (older than two days, not suspended) reporting the same
-- post or comment hide it until a moderator looks. Moderators' own content is exempt.
create function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
begin
  if new.target_type not in ('post', 'comment') then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id);
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible'
      and not exists (select 1 from public.moderators m where m.user_id = posts.author_id)
    returning author_id into author;
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    if exists (
      select 1 from public.comments c
      where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
        and not exists (select 1 from public.moderators m where m.user_id = c.author_id)
    ) then
      author := public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                         'Reported by several readers');
      perform public.notify_moderation(author, 'comment_pending',
        (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
    end if;
  end if;
  return new;
end;
$$;

create trigger reports_auto_hide after insert on public.reports
  for each row execute function public.auto_hide_reported();

-- Suspensions and limits for new accounts -------------------------------------------------

-- Before anything a person adds (comments, reactions, follows, reposts, reports, likes): not
-- while suspended, and not faster than a person reasonably would. Accounts younger than a day
-- get tighter limits. tg_argv: actor column, then hourly limits for new and other accounts
-- (0 means no limit, for tables without dates).
create function public.guard_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  new_account boolean;
  hourly int;
  recent int;
begin
  if public.is_service_role() then
    return new;
  end if;
  if public.is_suspended(actor) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = actor;
  hourly := tg_argv[2]::int;
  if new_account then
    hourly := tg_argv[1]::int;
  end if;
  if hourly > 0 then
    execute format(
      'select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 hour''',
      tg_table_schema, tg_table_name, tg_argv[0])
    into recent using actor;
    if recent >= hourly then
      raise exception 'Too many in a short time' using errcode = 'P0001', hint = 'rate_limited';
    end if;
  end if;
  return new;
end;
$$;

create trigger comments_guard before insert on public.comments
  for each row execute function public.guard_activity('author_id', '10', '60');
create trigger reactions_guard before insert on public.reactions
  for each row execute function public.guard_activity('user_id', '60', '300');
create trigger follows_guard before insert on public.follows
  for each row execute function public.guard_activity('follower_id', '30', '200');
create trigger reposts_guard before insert on public.reposts
  for each row execute function public.guard_activity('user_id', '10', '60');
create trigger comment_likes_guard before insert on public.comment_likes
  for each row execute function public.guard_activity('user_id', '0', '0');
create trigger reports_guard before insert on public.reports
  for each row execute function public.guard_activity('reporter_id', '0', '0');

-- Publishing: not while suspended, and a daily cap (3 for accounts younger than a day).
create function public.guard_publishing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_account boolean;
  published int;
  daily int;
begin
  -- Only authors acting on their own posts (not moderators hiding them, not the system).
  if public.is_service_role() or new.status = 'draft'
     or new.author_id is distinct from (select auth.uid()) then
    return new;
  end if;
  if public.is_suspended(new.author_id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    return new; -- Already out: an edit, not a new post.
  end if;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = new.author_id;
  select count(*) into published from public.posts
  where author_id = new.author_id and id <> new.id and status <> 'draft'
    and published_at > now() - interval '1 day';
  daily := 20;
  if new_account then
    daily := 3;
  end if;
  if published >= daily then
    raise exception 'Too many posts today' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  return new;
end;
$$;

create trigger posts_guard before insert or update on public.posts
  for each row execute function public.guard_publishing();

-- A suspended account can't change its public profile either (the account can still sign in,
-- export its data or delete itself).
create function public.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_service_role() and public.is_suspended(new.id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();

-- Notices from moderation come from Quire itself, recorded with the recipient as the actor so no
-- moderator is named. Everything else still can't be sent to yourself.
alter table public.notifications drop constraint notifications_check;
alter table public.notifications add constraint notifications_check check (
  recipient_id <> actor_id
  or kind in ('post_hidden', 'post_restored', 'post_pending', 'comment_removed',
              'comment_restored', 'comment_pending', 'account_suspended', 'account_restored')
);

-- Dismissing means the reports were unfounded: anything hidden automatically comes back (a
-- moderator's own removal stays until restored on purpose).
create or replace function public.dismiss_reports(p_type text, p_id text, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_type not in ('post', 'comment', 'profile') then
    raise exception 'Unknown target';
  end if;
  if p_type = 'post' and p_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and exists (select 1 from public.posts where id = p_id::uuid and moderation = 'pending') then
    perform public.moderate_post(p_id::uuid, false, p_reason);
    return;
  end if;
  if p_type = 'comment' and p_id ~ '^[1-9][0-9]{0,17}$'
     and exists (select 1 from public.comments where id = p_id::bigint and moderation = 'pending') then
    perform public.moderate_comment(p_id::bigint, false, p_reason);
    return;
  end if;
  perform public.close_reports(p_type, p_id, 'dismissed');
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'dismiss', p_type, p_id, left(coalesce(p_reason, ''), 500));
end;
$$;

-- Which of these accounts are suspended right now (comment threads hide their words). Reveals no
-- reasons or dates, which stay private to the person and moderators.
create function public.suspended_among(p_users uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.profile_id from public.suspensions s
  where s.profile_id = any (p_users[1:1000]) and (s.until is null or s.until > now());
$$;

grant execute on function public.suspended_among(uuid[]) to anon, authenticated;
