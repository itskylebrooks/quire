-- Friends are mutual now. "Add to friends" sends a request (and follows); the other person
-- accepts or declines. Accepting makes both friends, each on the other's list, and follows back
-- if needed, so friends are always mutual followers. Declining is quiet. Removing a friend, or
-- either unfollowing the other, ends it on both sides. Friends posts still go only to the
-- writer's list: is_friend(owner, viewer) and can_view_post are unchanged.

-- Requests -------------------------------------------------------------------------------

create table public.friend_requests (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index friend_requests_to on public.friend_requests (to_id);
alter table public.friend_requests enable row level security;
-- Both people see a request between them; the sender may take it back, the receiver decline.
create policy "a request is seen by both" on public.friend_requests for select
  using ((select auth.uid()) in (from_id, to_id));
create policy "senders cancel, receivers decline" on public.friend_requests for delete
  using ((select auth.uid()) in (from_id, to_id));
grant select, delete on public.friend_requests to authenticated;

-- Taking a request back, or declining it, takes its notification with it (quietly).
create function public.friend_request_withdrawn() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.unnotify(old.to_id, old.from_id, 'friend_request');
  return old;
end;
$$;
create trigger friend_requests_withdrawn after delete on public.friend_requests
  for each row execute function public.friend_request_withdrawn();

-- Friendship, both ways ------------------------------------------------------------------

-- A friendship is two rows, one per side; adding or removing one side keeps the other in step.
create function public.mirror_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.friends (owner_id, friend_id) values (new.friend_id, new.owner_id)
    on conflict do nothing;
    return new;
  end if;
  delete from public.friends where owner_id = old.friend_id and friend_id = old.owner_id;
  return old;
end;
$$;
create trigger friends_mirror after insert or delete on public.friends
  for each row execute function public.mirror_friendship();

-- Clients no longer add friends directly: that happens by accepting a request.
drop policy "owners add friends" on public.friends;
revoke insert on public.friends from authenticated;

-- Existing lists were one-way; nothing ever accepted them. (Sample data only, before launch.)
delete from public.friends;

-- Sending and accepting --------------------------------------------------------------------

-- Not to yourself, not across a block, not while suspended or still on a sign-up handle.
create function public.check_friend_request(p_from uuid, p_to uuid) returns void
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
  if public.is_blocked(p_from, p_to) or public.is_blocked(p_to, p_from) then
    raise exception 'Blocked' using errcode = 'P0001', hint = 'blocked';
  end if;
end;
$$;
revoke execute on function public.check_friend_request(uuid, uuid) from public, anon, authenticated;

-- Make two people friends: a row each way, and each following the other.
create function public.befriend(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.friends (owner_id, friend_id) values (p_a, p_b) on conflict do nothing;
  insert into public.follows (follower_id, followee_id) values (p_a, p_b) on conflict do nothing;
  insert into public.follows (follower_id, followee_id) values (p_b, p_a) on conflict do nothing;
  delete from public.friend_requests
  where (from_id = p_a and to_id = p_b) or (from_id = p_b and to_id = p_a);
end;
$$;
revoke execute on function public.befriend(uuid, uuid) from public, anon, authenticated;

-- "Add to friends": a request to them (and a follow). If they'd already asked you, that's a yes.
-- Returns the state that results: 'sent' or 'friends'.
create function public.send_friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  perform public.check_friend_request(me, p_to);
  if exists (select 1 from public.friends where owner_id = me and friend_id = p_to) then
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_id = p_to and to_id = me) then
    perform public.befriend(me, p_to);
    perform public.notify(p_to, me, 'friend_accepted');
    return 'friends';
  end if;
  -- Not faster than a person would: at most 20 requests an hour.
  if (select count(*) from public.friend_requests
      where from_id = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many in a short time' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.follows (follower_id, followee_id) values (me, p_to) on conflict do nothing;
  insert into public.friend_requests (from_id, to_id) values (me, p_to) on conflict do nothing;
  perform public.notify(p_to, me, 'friend_request');
  return 'sent';
end;
$$;
revoke execute on function public.send_friend_request(uuid) from public, anon;
grant execute on function public.send_friend_request(uuid) to authenticated;

-- Accept a request someone sent you.
create function public.accept_friend_request(p_from uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  perform public.check_friend_request(me, p_from);
  if not exists (select 1 from public.friend_requests where from_id = p_from and to_id = me) then
    raise exception 'No such request' using errcode = 'P0001';
  end if;
  perform public.befriend(me, p_from);
  perform public.notify(p_from, me, 'friend_accepted');
end;
$$;
revoke execute on function public.accept_friend_request(uuid) from public, anon;
grant execute on function public.accept_friend_request(uuid) to authenticated;

-- Ending ------------------------------------------------------------------------------------

-- Unfollowing someone ends the friendship (friends are mutual followers) and withdraws any
-- request you'd sent them.
create function public.end_friendship_on_unfollow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friends where owner_id = old.follower_id and friend_id = old.followee_id;
  delete from public.friend_requests where from_id = old.follower_id and to_id = old.followee_id;
  return old;
end;
$$;
create trigger follows_end_friendship after delete on public.follows
  for each row execute function public.end_friendship_on_unfollow();

-- A block ends the friendship and any request between the two (the follows go already).
create or replace function public.end_follows_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  delete from public.friends
  where (owner_id = new.blocker_id and friend_id = new.blocked_id)
     or (owner_id = new.blocked_id and friend_id = new.blocker_id);
  delete from public.friend_requests
  where (from_id = new.blocker_id and to_id = new.blocked_id)
     or (from_id = new.blocked_id and to_id = new.blocker_id);
  delete from public.notifications
  where recipient_id = new.blocker_id and actor_id = new.blocked_id;
  delete from public.reposts r
  using public.posts p
  where r.post_id = p.id and p.author_id = new.blocker_id and r.user_id = new.blocked_id;
  return new;
end;
$$;

-- Notifications and pushes -------------------------------------------------------------------

-- Requests and acceptances sit with followers in the bell's tabs, each on its own.
create or replace function public.notification_groups(p_tab text, p_limit int)
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- A follow from someone you follow (a follow-back) stays on its own: it may come with
      -- "Send a friend request?".
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        and not (n.kind = 'follow' and exists (
          select 1 from public.follows f
          where f.follower_id = n.recipient_id and f.followee_id = n.actor_id))
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind in ('follow', 'friend_request', 'friend_accepted')
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- The two new kinds can be pushed, chosen with new followers.
alter table public.profiles drop constraint profiles_push_kinds_check;
alter table public.profiles add constraint profiles_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'follow', 'friend_request',
    'friend_accepted', 'repost', 'new_post', 'reaction', 'comment_like']);
update public.profiles set push_kinds = push_kinds || array['friend_request', 'friend_accepted']
where 'follow' = any(push_kinds);
