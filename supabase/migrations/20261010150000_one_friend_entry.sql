-- One action, one entry in the bell. Asking to be friends follows too, and accepting follows back,
-- so each made a "started following you" entry beside "wants to be friends" or "accepted your
-- friend request". The follow made by the friend action now goes without its own entry. A follow
-- that already existed keeps its old entry.

create or replace function public.befriend(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  added int;
begin
  insert into public.friends (owner_id, friend_id) values (p_a, p_b) on conflict do nothing;
  -- A follow that comes with becoming friends says nothing the friendship doesn't: its "started
  -- following you" entry goes, and the acceptance speaks for it.
  insert into public.follows (follower_id, followee_id) values (p_a, p_b) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.unnotify(p_b, p_a, 'follow');
  end if;
  insert into public.follows (follower_id, followee_id) values (p_b, p_a) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.unnotify(p_a, p_b, 'follow');
  end if;
  delete from public.friend_requests
  where (from_id = p_a and to_id = p_b) or (from_id = p_b and to_id = p_a);
end;
$$;

create or replace function public.send_friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  added int;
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
  get diagnostics added = row_count;
  insert into public.friend_requests (from_id, to_id) values (me, p_to) on conflict do nothing;
  perform public.notify(p_to, me, 'friend_request');
  -- The follow that comes with asking is part of the request: one entry, not two.
  if added > 0 then
    perform public.unnotify(p_to, me, 'follow');
  end if;
  return 'sent';
end;
$$;
