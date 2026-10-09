-- Quire's own account: the blog where Quire posts its updates. Every account follows it from the
-- moment it picks a handle (and may unfollow, like any blog). Its posts reach the feed and the
-- bell, never email or browser notifications: a follow nobody chose shouldn't fill inboxes. It
-- carries an "Official" mark, can't be befriended, isn't suggested, and handles that could pass
-- for it are reserved. The dashboard makes an account official (docs/launch.md §9).

alter table public.profiles add column official boolean not null default false;
-- No grant: only the dashboard (make_official) sets it.

-- Handles that read as Quire speaking: the reserved words, and any word that starts with "quire"
-- (quire-team, the_quire, quirehq), but not words that merely contain it (esquire, acquire).
create or replace function public.is_reserved_handle(p_handle text) returns boolean
language sql immutable as $$
  select lower(p_handle) in (
    'quire', 'quireblog', 'admin', 'administrator', 'root', 'system', 'staff', 'team', 'official',
    'support', 'help', 'security', 'moderator', 'moderators', 'mod', 'mods', 'abuse', 'legal',
    'privacy', 'about', 'settings', 'login', 'signup', 'api', 'www', 'mail', 'news', 'blog',
    'null', 'undefined', 'deleted', 'anonymous', 'everyone'
  ) or lower(p_handle) ~ '(^|[-_])quire';
$$;

-- The official account may hold a reserved handle (that's what they're kept for).
create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  if public.is_placeholder_handle(new.handle)
     or (public.is_reserved_handle(new.handle) and not new.official)
     or exists (select 1 from public.retired_handles r
                where r.handle = new.handle and (r.until is null or r.until > now())) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many. Leaving the
  -- placeholder doesn't count.
  if not public.is_placeholder_handle(old.handle)
     and (select count(*) from public.handle_history
          where profile_id = new.id and changed_at > now() - interval '30 days'
            and not public.is_placeholder_handle(handle)) >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

-- Make an account Quire's own: handle @quire, the mark, and every account with a handle following
-- it. Run from the dashboard: select public.make_official('<the account''s id>');
create function public.make_official(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
  set official = true, handle = 'quire', age_confirmed_at = coalesce(age_confirmed_at, now())
  where id = p_user;
  if not found then
    raise exception 'No such account' using errcode = 'P0001';
  end if;
  insert into public.follows (follower_id, followee_id)
  select p.id, p_user from public.profiles p
  where p.id <> p_user and not public.is_placeholder_handle(p.handle::text)
  on conflict do nothing;
end;
$$;
revoke execute on function public.make_official(uuid) from public, anon, authenticated;
grant execute on function public.make_official(uuid) to service_role;

-- A new account follows Quire as it leaves its temporary handle.
create function public.follow_official() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_placeholder_handle(old.handle::text)
     and not public.is_placeholder_handle(new.handle::text) then
    insert into public.follows (follower_id, followee_id)
    select new.id, p.id from public.profiles p where p.official and p.id <> new.id
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.follow_official() from public, anon, authenticated;
create trigger profiles_follow_official after update of handle on public.profiles
  for each row execute function public.follow_official();

create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
  from_quire boolean := exists (select 1 from public.profiles where id = new.author_id and official);
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and (q.subscriber_id is not null or not public.is_friend(new.author_id, q.recipient_id));
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  -- Quire's own updates reach everyone through the follow it starts with: the feed and the bell,
  -- never a browser notification (marked as pushed) nor an email.
  insert into public.notifications
    (recipient_id, actor_id, kind, post_id, created_at, visible_at, pushed_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at,
    case when from_quire then now() end
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and not from_quire
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  -- Email-only subscribers have no account, so never a place on a friends list.
  if new.audience = 'public' then
    insert into public.post_email_queue (subscriber_id, post_id, send_after)
    select es.id, new.id, goes_live_at
    from public.email_subscribers es
    where es.author_id = new.author_id and es.confirmed_at is not null
    on conflict do nothing;
  end if;
  new.announced_at := now();
  return new;
end;
$$;

create or replace function public.suggested_blogs(p_limit int default 5)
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
      and not p.official -- Everyone starts out following Quire; it isn't a suggestion.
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

create or replace function public.check_friend_request(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Invalid friend request' using errcode = 'P0001';
  end if;
  if public.is_suspended(p_from) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if public.is_placeholder_handle((select handle::text from public.profiles where id = p_from)) then
    raise exception 'Choose a handle first' using errcode = 'P0001', hint = 'handle_needed';
  end if;
  -- Quire's own account is followed by everyone and is nobody's friend.
  if exists (select 1 from public.profiles where id in (p_from, p_to) and official) then
    raise exception 'Not with Quire' using errcode = 'P0001', hint = 'official';
  end if;
  if public.is_blocked(p_from, p_to) or public.is_blocked(p_to, p_from) then
    raise exception 'Blocked' using errcode = 'P0001', hint = 'blocked';
  end if;
end;
$$;
