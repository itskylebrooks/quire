-- A message can answer an earlier one in the same conversation (a reply, shown with a quote of
-- what it answers). Removing a message doesn't touch replies to it: their quote says it was
-- removed.

alter table public.messages
  add column reply_to bigint references public.messages (id) on delete set null;

drop function public.send_message(uuid, text);
create function public.send_message(p_to uuid, p_body text, p_reply_to bigint default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  words text := btrim(coalesce(p_body, ''), E' \t\r\n');
  conversation uuid;
  message bigint;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_to = me then
    raise exception 'Not to yourself' using errcode = 'P0001';
  end if;
  if words = '' or char_length(words) > 2000 then
    raise exception 'A message is 1 to 2,000 characters' using errcode = 'P0001', hint = 'length';
  end if;
  if not public.is_friend(p_to, me) or not public.is_friend(me, p_to)
     or public.is_blocked(me, p_to) or public.is_blocked(p_to, me) then
    raise exception 'Only between friends' using errcode = 'P0001', hint = 'not_friends';
  end if;
  insert into public.conversations (user_a, user_b)
  values (least(me, p_to), greatest(me, p_to))
  on conflict (user_a, user_b) do update set last_message_at = now()
  returning id into conversation;
  -- Only a message of this conversation can be answered.
  if p_reply_to is not null and not exists (
    select 1 from public.messages m where m.id = p_reply_to and m.conversation_id = conversation
  ) then
    raise exception 'Not in this conversation' using errcode = 'P0001', hint = 'reply_elsewhere';
  end if;
  insert into public.messages (conversation_id, sender_id, body, reply_to)
  values (conversation, me, words, p_reply_to)
  returning id into message;
  insert into public.conversation_reads (conversation_id, user_id)
  values (conversation, me)
  on conflict (conversation_id, user_id) do update set read_at = now();
  insert into public.notifications (recipient_id, actor_id, kind)
  select p_to, me, 'message'
  where not exists (
    select 1 from public.notifications n
    where n.recipient_id = p_to and n.actor_id = me and n.kind = 'message' and n.read_at is null
  );
  return message;
end;
$$;
revoke execute on function public.send_message(uuid, text, bigint) from public, anon;
grant execute on function public.send_message(uuid, text, bigint) to authenticated, service_role;
