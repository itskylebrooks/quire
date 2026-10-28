-- Direct messages: plain text between two friends, and nothing more. Only mutual friends can
-- write to each other (friends end a conversation's sending, never its history), a message is up
-- to 2,000 characters, and there is no editing, no media, no reactions, no read receipts and no
-- live delivery: the thread is re-read now and then. Moderators act on a message only once it is
-- reported, the way they do on Friends posts; removing one is a statement of reasons, like a
-- comment's. The reasons: docs/decisions.md.

-- Conversations ---------------------------------------------------------------------------------

-- One row per pair of people, made by the first message between them (user_a < user_b, so a
-- pair has one row whoever wrote first).
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);
create index conversations_user_b on public.conversations (user_b);
alter table public.conversations enable row level security;

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  -- Empty only once a moderator removed it (the text is kept in the moderation log).
  body text not null check (char_length(body) <= 2000),
  moderation text not null default 'visible' check (moderation in ('visible', 'removed')),
  created_at timestamptz not null default now()
);
create index messages_by_conversation on public.messages (conversation_id, id);
-- The hourly limit counts a sender's recent messages.
create index messages_by_sender on public.messages (sender_id, created_at desc);
alter table public.messages enable row level security;

-- How far each person has read, kept to themselves: the other side never learns it (no read
-- receipts), which is why it isn't a column on the conversation.
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.conversation_reads enable row level security;

-- Who sees what -------------------------------------------------------------------------------

-- A conversation is open to its two people. Someone who blocked the other doesn't see it while
-- the block stands (blocking means not wanting to hear from them); the blocked person keeps the
-- history and isn't told anything, as everywhere else.
create function public.conversation_open_to_me(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation
      and (select auth.uid()) in (c.user_a, c.user_b)
      and not exists (
        select 1 from public.blocks b
        where b.blocker_id = (select auth.uid())
          and b.blocked_id = case when c.user_a = (select auth.uid()) then c.user_b else c.user_a end
      )
  );
$$;
revoke execute on function public.conversation_open_to_me(uuid) from public, anon;
grant execute on function public.conversation_open_to_me(uuid) to authenticated, service_role;

create policy "people see their conversations" on public.conversations for select
  using (public.conversation_open_to_me(id));
create policy "people read their messages" on public.messages for select
  using (public.conversation_open_to_me(conversation_id));
create policy "people see how far they read" on public.conversation_reads for select
  using ((select auth.uid()) = user_id);

-- Reading only: everything is written through the functions below, so clients can't set dates,
-- senders or states.
grant select on public.conversations, public.messages, public.conversation_reads to authenticated;
grant all on public.conversations, public.messages, public.conversation_reads to service_role;
grant all on sequence public.messages_id_seq to service_role;

-- Sending ---------------------------------------------------------------------------------------

-- Not while suspended, and not faster than a person would: 30 an hour for accounts younger than
-- a day, 300 otherwise.
create trigger messages_guard before insert on public.messages
  for each row execute function public.guard_activity('sender_id', '30', '300');

-- A message to a friend: finds or starts the conversation, and counts as having read it.
create function public.send_message(p_to uuid, p_body text) returns bigint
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
  -- Friends are mutual (the list is mirrored), and a block ends the friendship; both are checked
  -- all the same, so nothing slips through a gap between the two.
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
  return message;
end;
$$;
revoke execute on function public.send_message(uuid, text) from public, anon;
grant execute on function public.send_message(uuid, text) to authenticated, service_role;

-- Everything in it up to now has been read.
create function public.mark_conversation_read(p_conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.conversation_open_to_me(p_conversation) then
    return;
  end if;
  insert into public.conversation_reads (conversation_id, user_id)
  values (p_conversation, (select auth.uid()))
  on conflict (conversation_id, user_id) do update set read_at = now();
end;
$$;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated, service_role;

-- Reading ---------------------------------------------------------------------------------------

-- Your conversations, newest first: who, the last line, and whether there's anything unread.
-- Row-level security does the filtering (the reader's own rights).
create function public.conversations_page(p_limit int default 50)
returns table (
  id uuid,
  other_id uuid,
  last_at timestamptz,
  last_body text,
  last_sender_id uuid,
  last_removed boolean,
  unread boolean
)
language sql stable set search_path = '' as $$
  select c.id,
    case when c.user_a = (select auth.uid()) then c.user_b else c.user_a end,
    c.last_message_at,
    m.body,
    m.sender_id,
    m.moderation = 'removed',
    exists (
      select 1 from public.messages u
      where u.conversation_id = c.id and u.sender_id <> (select auth.uid())
        and u.created_at > coalesce(
          (select r.read_at from public.conversation_reads r
           where r.conversation_id = c.id and r.user_id = (select auth.uid())),
          '-infinity')
    )
  from public.conversations c
  join lateral (
    select l.body, l.sender_id, l.moderation from public.messages l
    where l.conversation_id = c.id order by l.id desc limit 1
  ) m on true
  order by c.last_message_at desc
  limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function public.conversations_page(int) from public, anon;
grant execute on function public.conversations_page(int) to authenticated, service_role;

-- How many conversations have something unread: the dot by Messages.
create function public.unread_conversations() returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.conversations c
  where exists (
    select 1 from public.messages u
    where u.conversation_id = c.id and u.sender_id <> (select auth.uid())
      and u.created_at > coalesce(
        (select r.read_at from public.conversation_reads r
         where r.conversation_id = c.id and r.user_id = (select auth.uid())),
        '-infinity')
  );
$$;
revoke execute on function public.unread_conversations() from public, anon;
grant execute on function public.unread_conversations() to authenticated, service_role;

-- Reports and moderation ------------------------------------------------------------------------

-- A message is one more thing to report. Moderators see it only through the report, never the
-- rest of the thread.
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post', 'comment', 'profile', 'message'));
alter table public.moderation_actions drop constraint moderation_actions_target_type_check;
alter table public.moderation_actions add constraint moderation_actions_target_type_check
  check (target_type in ('post', 'comment', 'profile', 'message'));
alter table public.moderation_actions drop constraint moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check
  check (action in (
    'hide_post', 'restore_post', 'remove_comment', 'restore_comment', 'remove_message',
    'restore_message', 'suspend', 'unsuspend', 'dismiss', 'auto_hide', 'unrank', 'rerank'
  ));

-- Only a message you received, still there, in a conversation open to you.
create or replace function public.check_report_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() then
    return new;
  end if;
  if new.target_type = 'post' then
    if new.target_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (
         select 1 from public.posts p
         where p.id = new.target_id::uuid and public.post_is_live(p)
           and public.can_view_post(p, (select auth.uid()))
       ) then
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
  elsif new.target_type = 'message' then
    if new.target_id !~ '^[1-9][0-9]{0,17}$'
       or not exists (
         select 1 from public.messages m
         where m.id = new.target_id::bigint and m.moderation = 'visible'
           and m.sender_id <> (select auth.uid())
           and public.conversation_open_to_me(m.conversation_id)
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.profiles where id::text = new.target_id) then
    raise exception 'Nothing to report' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- The sender is told, from "Quire", like any other statement of reasons.
alter table public.notifications drop constraint notifications_check;
alter table public.notifications add constraint notifications_check check (
  recipient_id <> actor_id
  or kind in ('post_hidden', 'post_restored', 'post_pending', 'comment_removed',
              'comment_restored', 'comment_pending', 'account_suspended', 'account_restored',
              'report_resolved', 'report_dismissed', 'message_removed', 'message_restored')
);

-- Remove a message (the text goes to the log, so restoring brings it back as it was) or
-- restore it. Removing names the rule broken and why; both close the reports about it.
create function public.moderate_message(
  p_message bigint, p_remove boolean, p_reason text default '', p_rule text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.messages;
  saved jsonb;
  why text := left(coalesce(p_reason, ''), 500);
  rule text := coalesce(p_rule, '');
begin
  perform public.require_moderator();
  perform public.check_statement(p_remove, why, rule);
  select * into m from public.messages where id = p_message for update;
  if not found then
    raise exception 'No such message';
  end if;
  if p_remove then
    if m.moderation = 'visible' then
      insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, rule, snapshot)
      values ((select auth.uid()), 'remove_message', 'message', p_message::text, why, rule,
              jsonb_build_object('body', m.body));
      update public.messages set moderation = 'removed', body = '' where id = p_message;
      perform public.notify_moderation(m.sender_id, 'message_removed', null, null, why, rule);
    end if;
    perform public.close_reports('message', p_message::text, 'resolved');
    return;
  end if;
  if m.moderation = 'visible' then
    perform public.close_reports('message', p_message::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'message', p_message::text, why);
    return;
  end if;
  select snapshot into saved from public.moderation_actions
  where target_type = 'message' and target_id = p_message::text and snapshot ? 'body'
  order by created_at desc limit 1;
  update public.messages set moderation = 'visible', body = coalesce(saved ->> 'body', '')
  where id = p_message;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'restore_message', 'message', p_message::text, why);
  perform public.close_reports('message', p_message::text, 'dismissed');
  perform public.notify_moderation(m.sender_id, 'message_restored', null, null, why);
end;
$$;
revoke execute on function public.moderate_message(bigint, boolean, text, text) from public, anon;
grant execute on function public.moderate_message(bigint, boolean, text, text) to authenticated, service_role;

-- Dismissing reports about a message is the same as about a blog: the reports close.
create or replace function public.dismiss_reports(p_type text, p_id text, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_type not in ('post', 'comment', 'profile', 'message') then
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
