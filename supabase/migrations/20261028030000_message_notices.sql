-- A new message reaches its recipient: a push (on by default, a kind to untick like any other)
-- and, for those who turn it on, an email. Never one per message: a conversation gets one notice
-- while it stays unread, and the next only once it has been opened. The bell stays as it was
-- (the dot by Messages does its job there), so the notice is a notification row the bell never
-- shows. docs/decisions.md.

-- Settings ---------------------------------------------------------------------------------------

alter table public.account_settings add column email_messages boolean not null default false;
grant update (email_messages) on public.account_settings to authenticated;
-- The watermark the messages email works from (like activity_emailed_at for replies).
alter table public.account_settings add column messages_emailed_at timestamptz;

alter table public.profiles drop constraint profiles_push_kinds_check;
alter table public.profiles add constraint profiles_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'follow', 'friend_request',
    'friend_accepted', 'repost', 'new_post', 'reaction', 'comment_like', 'message']);
alter table public.profiles alter column push_kinds set default
  array['comment', 'reply', 'mention', 'follow', 'friend_request', 'friend_accepted', 'repost',
    'new_post', 'message'];
-- On for everyone who gets pushes at all.
update public.profiles set push_kinds = push_kinds || array['message']
where cardinality(push_kinds) > 0 and not ('message' = any(push_kinds));

-- The notice -------------------------------------------------------------------------------------

-- Sending leaves one 'message' notification for the recipient, unless one from this sender is
-- still unread (they haven't opened the thread since): then the one they have stands for it.
create or replace function public.send_message(p_to uuid, p_body text) returns bigint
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
  insert into public.messages (conversation_id, sender_id, body)
  values (conversation, me, words)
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

-- Opening the thread reads its notice too, so the next message brings a new one.
create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  other uuid;
begin
  if me is null or not public.conversation_open_to_me(p_conversation) then
    return;
  end if;
  insert into public.conversation_reads (conversation_id, user_id)
  values (p_conversation, me)
  on conflict (conversation_id, user_id) do update set read_at = now();
  select case when c.user_a = me then c.user_b else c.user_a end into other
  from public.conversations c where c.id = p_conversation;
  update public.notifications set read_at = now()
  where recipient_id = me and actor_id = other and kind = 'message' and read_at is null;
end;
$$;

-- Not in the bell ---------------------------------------------------------------------------------

create or replace function public.notification_groups(p_tab text, p_limit int, p_time_zone text default 'UTC')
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
          to_char(n.created_at at time zone public.safe_time_zone(p_time_zone), 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      -- A message's notice is for push and email alone: Messages has its own dot.
      and n.kind <> 'message'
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

-- The email -------------------------------------------------------------------------------------

-- Who is due an email about messages: those who turned it on, with a notice unread for a quarter
-- of an hour (time to read it in the app, or get the push) that no email has covered yet, and
-- not more than one email an hour. Claimed once (the watermark moves), like the replies email.
create function public.claim_message_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.messages_emailed_at
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where s.email_messages and u.email is not null
      and coalesce(s.messages_emailed_at, '-infinity') < now() - interval '1 hour'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.kind = 'message' and n.read_at is null
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.messages_emailed_at, now() - interval '7 days')
      )
    order by s.messages_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set messages_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.messages_emailed_at as since
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'url', '/messages/' || a.handle
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     where n.recipient_id = c.user_id and n.kind = 'message' and n.read_at is null
       and n.created_at > coalesce(c.since, now() - interval '7 days'))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;
revoke execute on function public.claim_message_emails(int) from public, anon, authenticated;
grant execute on function public.claim_message_emails(int) to service_role;
