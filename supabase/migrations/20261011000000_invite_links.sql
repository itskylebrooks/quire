-- Invite links (/@you/invite). Someone who joins through one asks to be your friend as their
-- account is set up, and follows you; you accept or decline it like any request, so the link
-- grants nothing by itself and can be shared anywhere. The request says how they came: its
-- notification carries {"invited": true}, and only an account in its first day can say so.

-- /@you/invite is the invite page, so no post can take that address.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in (
    'followers', 'following', 'friends', 'rss', 'reposts', 'recommended', 'invite'
  ));

create function public.join_by_invite(p_inviter uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  result text;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles where id = me and created_at > now() - interval '1 day'
  ) then
    raise exception 'Only a new account joins by invite' using errcode = 'P0001';
  end if;
  -- Everything a request checks (blocks, suspensions, Quire's own account) still applies.
  result := public.send_friend_request(p_inviter);
  if result = 'sent' then
    update public.notifications set data = data || jsonb_build_object('invited', true)
    where recipient_id = p_inviter and actor_id = me and kind = 'friend_request';
  end if;
  return result;
end;
$$;
revoke execute on function public.join_by_invite(uuid) from public, anon;
grant execute on function public.join_by_invite(uuid) to authenticated;
