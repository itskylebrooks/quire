-- Fixes from an independent review of topics, discovery and moderation.

-- Moderators -----------------------------------------------------------------------------

-- A suspended moderator has no powers until the suspension ends.
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()))
    and not public.is_suspended((select auth.uid()));
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.moderators where user_id = (select auth.uid()) and role = 'admin'
  ) and not public.is_suspended((select auth.uid()));
$$;

-- Who acted stays on record even if that moderator later deletes their account.
alter table public.moderation_actions add column moderator_handle text;

create function public.record_moderator_handle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.moderator_handle := (select handle from public.profiles where id = new.moderator_id);
  return new;
end;
$$;

create trigger moderation_actions_handle before insert on public.moderation_actions
  for each row execute function public.record_moderator_handle();

update public.moderation_actions a set moderator_handle = p.handle
from public.profiles p where p.id = a.moderator_id;

-- Suspensions ------------------------------------------------------------------------------

-- People see their own suspension (when and why) but not which moderator made it.
revoke select on public.suspensions from anon, authenticated;
grant select (profile_id, until, reason, created_at) on public.suspensions to authenticated;

-- A suspended person can't change what others see of them: comment text, the blog menu,
-- sections or images. Removing things stays possible (blanking a comment, deleting a link).
create function public.guard_suspended_caller() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() or not public.is_suspended((select auth.uid())) then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'comments' then
    -- Blanking (deleting) is fine; writing new words is not.
    if new.body = '' or new.body is not distinct from old.body then
      return new;
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
end;
$$;

create trigger comments_guard_suspended before update on public.comments
  for each row execute function public.guard_suspended_caller();
create trigger menu_links_guard_suspended before insert or update on public.menu_links
  for each row execute function public.guard_suspended_caller();
create trigger sections_guard_suspended before insert or update on public.sections
  for each row execute function public.guard_suspended_caller();

drop policy "users upload their own images" on storage.objects;
create policy "users upload their own images" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not public.is_suspended((select auth.uid()))
  );

-- A suspended person's reposts (and what they wrote with them) leave feeds.
drop policy "reposts of listed posts are public" on public.reposts;
create policy "reposts of listed posts are public" on public.reposts for select
  using (
    not public.is_suspended(user_id)
    and exists (select 1 from public.posts p where p.id = post_id and public.post_is_listed(p))
  );

-- Suspending never shortens a suspension already in force, and can take the person's comments
-- down with it (each kept in the log, restorable).
drop function public.suspend_account(uuid, timestamptz, text);
create function public.suspend_account(
  p_user uuid,
  p_until timestamptz,
  p_reason text default '',
  p_remove_comments boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_until timestamptz;
  active boolean;
  why text := left(coalesce(p_reason, ''), 500);
  comment_id bigint;
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot suspend yourself';
  end if;
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can suspend moderators' using errcode = '42501';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'A suspension must end in the future';
  end if;
  select until, true into current_until, active from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if active and (current_until is null or (p_until is not null and current_until > p_until)) then
    p_until := current_until; -- Keep the longer one.
  end if;
  insert into public.suspensions (profile_id, until, reason, created_by)
  values (p_user, p_until, why, (select auth.uid()))
  on conflict (profile_id) do update
    set until = excluded.until, reason = excluded.reason,
        created_by = excluded.created_by, created_at = now();
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
  values ((select auth.uid()), 'suspend', 'profile', p_user::text, why,
          jsonb_build_object('until', p_until, 'removed_comments', p_remove_comments));
  if p_remove_comments then
    for comment_id in
      select id from public.comments
      where author_id = p_user and moderation = 'visible' and deleted_at is null
    loop
      perform public.take_down_comment(comment_id, 'removed', (select auth.uid()), 'remove_comment', why);
      perform public.close_reports('comment', comment_id::text, 'resolved');
    end loop;
  end if;
  perform public.close_reports('profile', p_user::text, 'resolved');
  perform public.notify_moderation(p_user, 'account_suspended', null, null, why);
end;
$$;

revoke execute on function public.suspend_account(uuid, timestamptz, text, boolean) from public, anon;
grant execute on function public.suspend_account(uuid, timestamptz, text, boolean) to authenticated;

-- Lifting: never your own, and a moderator's only by an admin.
create or replace function public.unsuspend_account(p_user uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot lift your own suspension' using errcode = '42501';
  end if;
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can lift a moderator''s suspension' using errcode = '42501';
  end if;
  delete from public.suspensions where profile_id = p_user;
  if not found then
    return;
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'unsuspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500));
  perform public.notify_moderation(p_user, 'account_restored', null, null, p_reason);
end;
$$;

-- Deleting the account doesn't escape a suspension: the address can't sign up again until it
-- ends. Only a hash of the address is kept.
create table public.suspended_signups (
  email_hash text primary key,
  until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.suspended_signups enable row level security; -- Server-side only.

create or replace function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.suspensions;
  email text;
begin
  select * into s from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if found then
    select u.email into email from auth.users u where u.id = p_user;
    if email is not null then
      insert into public.suspended_signups (email_hash, until)
      values (encode(sha256(convert_to(lower(email), 'UTF8')), 'hex'), s.until)
      on conflict (email_hash) do update set until = excluded.until;
    end if;
  end if;
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

revoke execute on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;

create or replace function public.create_profile_for_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and exists (
    select 1 from public.suspended_signups
    where email_hash = encode(sha256(convert_to(lower(new.email), 'UTF8')), 'hex')
      and (until is null or until > now())
  ) then
    raise exception 'This address belongs to a suspended account';
  end if;
  insert into public.profiles (id, handle)
  values (new.id, 'user-' || right(replace(new.id::text, '-', ''), 16));
  return new;
end;
$$;

-- Comments: restoring never brings back text its author deleted -----------------------------

-- A comment's saved text is forgotten when its author deletes it or their account.
create function public.forget_comment_text(p_comment bigint) returns void
language sql security definer set search_path = '' as $$
  update public.moderation_actions set snapshot = snapshot - 'body'
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body';
$$;

revoke execute on function public.forget_comment_text(bigint) from public, anon, authenticated;

create or replace function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  perform public.forget_comment_text(c.id);
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

create or replace function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.moderation_actions a set snapshot = a.snapshot - 'body'
  where a.target_type = 'comment' and a.snapshot ? 'body'
    and a.target_id in (select id::text from public.comments where author_id = p_user);
  update public.comments c set body = '', deleted_at = coalesce(c.deleted_at, now())
  where c.author_id = p_user
    and exists (select 1 from public.comments r where r.parent_id = c.id and r.author_id is distinct from p_user);
  delete from public.comments where author_id = p_user and deleted_at is null;
end;
$$;

-- Taking a comment down keeps its likes (new likes are refused while it's down; readers don't
-- see counts on hidden comments), so restoring brings it back whole.
create or replace function public.take_down_comment(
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
            case when c.deleted_at is null then jsonb_build_object('body', c.body) end);
    update public.comments set moderation = p_state, body = '' where id = p_comment;
  elsif c.moderation <> p_state then
    update public.comments set moderation = p_state where id = p_comment;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  end if;
  return c.author_id;
end;
$$;

create or replace function public.moderate_comment(p_comment bigint, p_remove boolean, p_reason text default '')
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
    perform public.close_reports('comment', p_comment::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
    return;
  end if;
  select snapshot into saved from public.moderation_actions
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body'
  order by created_at desc limit 1;
  -- Text its author deleted (or a deleted account's) stays gone.
  update public.comments
  set moderation = 'visible',
      body = case when c.deleted_at is null then coalesce(saved ->> 'body', '') else '' end
  where id = p_comment;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'restore_comment', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  perform public.close_reports('comment', p_comment::text, 'dismissed');
  if c.author_id is not null then
    perform public.notify_moderation(c.author_id, 'comment_restored', c.post_id, p_comment, p_reason);
  end if;
end;
$$;

-- Reports and automatic hiding ---------------------------------------------------------------

-- You can only report what you can see.
create function public.check_report_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() then
    return new;
  end if;
  if new.target_type = 'post' then
    if new.target_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.posts p where p.id = new.target_id::uuid and public.post_is_open(p)) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif new.target_type = 'comment' then
    if new.target_id !~ '^[1-9][0-9]{0,17}$'
       or not exists (
         select 1 from public.comments c
         where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
           and public.post_visible(c.post_id)
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.profiles where id::text = new.target_id) then
    raise exception 'Nothing to report' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger reports_check_target before insert on public.reports
  for each row execute function public.check_report_target();

-- Automatic hiding ignores reporters the author has blocked, and doesn't second-guess a
-- moderator who already looked at the same thing in the last 30 days.
create or replace function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
begin
  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.author_id into author from public.posts p where p.id = new.target_id::uuid;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    select c.author_id into author from public.comments c where c.id = new.target_id::bigint;
  else
    return new;
  end if;
  if author is null or exists (select 1 from public.moderators m where m.user_id = author) then
    return new;
  end if;
  if exists (
    select 1 from public.moderation_actions a
    where a.target_type = new.target_type and a.target_id = new.target_id
      and a.moderator_id is not null and a.created_at > now() - interval '30 days'
  ) then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id)
    and not exists (
      select 1 from public.blocks b where b.blocker_id = author and b.blocked_id = r.reporter_id
    );
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif exists (
    select 1 from public.comments c
    where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
  ) then
    perform public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                     'Reported by several readers');
    perform public.notify_moderation(author, 'comment_pending',
      (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
  end if;
  return new;
end;
$$;

-- Publishing: the daily cap counts posts that went out, not ones scheduled for later.
create or replace function public.guard_publishing() returns trigger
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
    and published_at > now() - interval '1 day' and published_at <= now();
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

-- Moderators can open what they review (never drafts) ---------------------------------------

create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.post_is_open(p) or p.author_id = (select auth.uid())
         or (p.status <> 'draft' and public.is_moderator()));
$$;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid())
           or (p.status <> 'draft' and public.is_moderator()))
  );
$$;

-- Blocks: nobody can ask the database who blocked whom ---------------------------------------

-- Both answer only about the caller.
create function public.blocks_me(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.blocks where blocker_id = p_user and blocked_id = (select auth.uid())
  );
$$;

create function public.blocked_with_me(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.blocks
    where (blocker_id = (select auth.uid()) and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = (select auth.uid()))
  );
$$;

drop policy "users follow as themselves" on public.follows;
create policy "users follow as themselves" on public.follows for insert
  with check ((select auth.uid()) = follower_id and not public.blocked_with_me(followee_id));

drop policy "users repost as themselves" on public.reposts;
create policy "users repost as themselves" on public.reposts for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.posts p
      where p.id = post_id
        and public.post_is_listed(p)
        and p.author_id <> (select auth.uid())
        and not public.blocks_me(p.author_id)
    )
  );

-- Discovery, rebuilt for correctness and speed --------------------------------------------------

-- Distinct people (not the author, not suspended) who engaged with a post.
create or replace function public.post_engagement(p_post uuid, p_author uuid)
returns table (reactors int, commenters int, reposters int)
language sql stable security invoker as $$
  select
    (select count(distinct r.user_id)::int from public.reactions r
      where r.post_id = p_post and r.user_id <> p_author and not public.is_suspended(r.user_id)),
    (select count(distinct c.author_id)::int from public.comments c
      where c.post_id = p_post and c.author_id <> p_author
        and c.deleted_at is null and c.moderation = 'visible'
        and not public.is_suspended(c.author_id)),
    -- Suspended people's reposts are already hidden by row-level security.
    (select count(*)::int from public.reposts rp where rp.post_id = p_post);
$$;

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as materialized (
  select l.*,
    (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
      / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and not public.blocked_with_me(l.author_id)
)
select s.*,
  s.raw * power(0.5, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)) as score
from scored s;

grant select on public.trending_posts to anon, authenticated;

drop function public.for_you_feed(int, int);
create function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (
  post_id uuid,
  reason text,
  reason_topic text,
  reason_user uuid,
  reason_kind text,
  score float8
)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  -- Candidates from each source, each bounded and index-backed, so a busy site never pushes
  -- the blogs and topics you follow out of reach.
  pool as (
    (select l.id from public.listed_posts l
      where l.author_id in (select id from followed) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select x.post_id from (
        select r.post_id, r.created_at from public.reactions r where r.user_id in (select id from followed)
        union all
        select c.post_id, c.created_at from public.comments c
          where c.author_id in (select id from followed) and c.deleted_at is null and c.moderation = 'visible'
        union all
        select rp.post_id, rp.created_at from public.reposts rp where rp.user_id in (select id from followed)
      ) x
      where x.created_at > now() - interval '21 days'
      order by x.created_at desc limit 300)
    union
    (select l.id from public.listed_posts l
      where l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.id in (select id from pool)
      and l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  signals as materialized (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.who as friend,
      friends.kind as friend_kind,
      -- Read before today: today's reading doesn't reshuffle the feed while you page through it.
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
          and v.viewed_on < current_date
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count,
        (array_agg(x.who order by x.rank, x.at desc))[1] as who,
        (array_agg(x.kind order by x.rank, x.at desc))[1] as kind
      from (
        select r.user_id as who, 'reacted' as kind, 1 as rank, r.created_at as at
          from public.reactions r where r.post_id = c.id
        union all
        select rp.user_id, 'reposted', 2, rp.created_at from public.reposts rp where rp.post_id = c.id
        union all
        select cm.author_id, 'commented', 3, cm.created_at from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
    ) friends
  ),
  scored as materialized (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(greatest(extract(epoch from (now() - s.live_at)), 0) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, least(row_number() over (partition by r.author_id order by r.raw desc) - 1, 30)) as final
    from scored r
  )
  select r.id,
    case
      when r.by_followed then 'following'
      when r.friend_count > 0 then 'friends'
      when r.topic_hits > 0 then 'topic'
      else 'popular'
    end,
    r.hit_topic,
    r.friend,
    r.friend_kind,
    r.final
  from ranked r
  -- Past the end of the list there is nothing more (rather than the last page again).
  where p_offset <= 500
  order by r.final desc, r.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.for_you_feed(int, int) from public, anon;
grant execute on function public.for_you_feed(int, int) to authenticated;

-- Who to follow: grouped counts over small sets instead of a scan per profile.
drop function public.suggested_blogs(int);
create function public.suggested_blogs(p_limit int default 5)
returns table (profile_id uuid, reason text, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  mutual as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    where f.follower_id in (select id from followed)
    group by f.followee_id
    order by n desc limit 200
  ),
  topical as (
    select l.author_id as id, count(*)::int as n
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '90 days'
    group by l.author_id
    order by n desc limit 200
  ),
  popular as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    group by f.followee_id
    order by n desc limit 200
  ),
  recent as (
    select l.author_id as id from public.listed_posts l
    where l.live_at > now() - interval '30 days'
    group by l.author_id
    order by max(l.live_at) desc limit 200
  ),
  candidates as (
    select id from mutual union select id from topical union select id from popular
    union select id from recent
  ),
  scored as (
    select c.id,
      coalesce((select n from mutual m where m.id = c.id), 0) as mutual,
      coalesce((select n from topical t where t.id = c.id), 0) as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
    join public.profiles p on p.id = c.id
    where c.id is distinct from (select id from me)
      and c.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not public.blocked_with_me(c.id)
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  where s.last_post is not null -- Only blogs with something to read (listed, so not suspended).
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

grant execute on function public.suggested_blogs(int) to anon, authenticated;

-- Read next: start from the posts sharing this one's topics and the author's own recent posts
-- (both index lookups), then rank that small set.
create function public.open_post_source(p_post uuid)
returns table (author_id uuid, topics text[])
language sql stable security definer set search_path = '' as $$
  select p.author_id,
    coalesce((select array_agg(pt.topic) from public.post_topics pt where pt.post_id = p.id), '{}')
  from public.posts p
  where p.id = p_post and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;

drop function public.related_posts(uuid, int);
create function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select * from public.open_post_source(p_post)
  ),
  pool as (
    (select pt.post_id from public.post_topics pt
      where pt.topic = any (coalesce((select topics from source), '{}'::text[])) and pt.post_id <> p_post
      group by pt.post_id
      order by count(*) desc
      limit 200)
    union
    (select l.id from public.listed_posts l
      where l.author_id = (select author_id from source) and l.id <> p_post
      order by l.live_at desc limit 50)
  ),
  candidates as (
    select l.id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic = any (coalesce((select topics from source), '{}'::text[])))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id in (select post_id from pool)
      and l.live_at > now() - interval '365 days'
      and not public.blocked_with_me(l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(greatest(extract(epoch from (now() - c.live_at)), 0) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

grant execute on function public.related_posts(uuid, int) to anon, authenticated;

-- Topic feeds: 'latest' is a plain newest-first list; 'top' ranks the last 90 days.
drop function public.topic_posts(text, text, int, int);
create function public.topic_posts(
  p_topic text,
  p_sort text default 'top',
  p_offset int default 0,
  p_limit int default 20
) returns table (post_id uuid, score float8)
language plpgsql stable security invoker as $$
begin
  if p_sort = 'latest' then
    return query
    select l.id, extract(epoch from l.live_at)::float8
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic = p_topic and not public.blocked_with_me(l.author_id)
    order by l.live_at desc, l.id desc
    offset least(greatest(p_offset, 0), 1000)
    limit least(greatest(p_limit, 1), 50);
    return;
  end if;
  return query
  with scored as materialized (
    select l.id, l.author_id,
      (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.3) as raw
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where pt.topic = p_topic and l.live_at > now() - interval '90 days'
      and not public.blocked_with_me(l.author_id)
  )
  select s.id,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 2 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
end;
$$;

grant execute on function public.topic_posts(text, text, int, int) to anon, authenticated;

drop function public.blocked_either_way(uuid, uuid);

-- The old two-person check stays for the database's own (definer) use only.
revoke execute on function public.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.open_post_source(uuid) from public;
grant execute on function public.open_post_source(uuid) to anon, authenticated;

-- Views are for reading. topic_stats in particular runs with its owner's rights (to count
-- private topic follows), so a write through it would bypass every check.
do $$
declare
  v record;
begin
  for v in select viewname from pg_views where schemaname = 'public' loop
    execute format('revoke insert, update, delete, truncate on public.%I from public, anon, authenticated', v.viewname);
  end loop;
end;
$$;
