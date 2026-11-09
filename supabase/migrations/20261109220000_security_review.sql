-- Fixes from the security review of 2026-11-09 (docs/decisions.md).

-- Profiles: only what a page shows ---------------------------------------------------------------

-- Anyone with the public key could read every column of every profile, including who invited
-- whom (invited_by, kept for moderation) and when each person confirmed their age and accepted
-- the Terms. A table-wide grant can't leave columns out, so the read is now column by column;
-- those three stay with the server (the service role) and the database's own functions.
revoke select on public.profiles from anon, authenticated;
grant select (
  id, handle, display_name, bio, avatar_url, links, created_at, official, searchable,
  show_author, show_sections, show_follows, notify_new_posts, push_kinds, terms_version
) on public.profiles to anon, authenticated;

-- Invites: counted when the account is made ------------------------------------------------------

-- A link was only checked (not used) when the app made an invited person's account, and counted
-- later, at the welcome step, which an account could skip by setting its handle itself. So one
-- working link let in any number of accounts, none recorded as invited. Now the join is counted,
-- and the inviter recorded, the moment the account is made (features/auth/actions.ts), under the
-- same lock and cap as before. The service role only: the app calls it right after making the
-- account.
create function public.claim_invite(p_hash text, p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  inviter uuid;
begin
  update public.invite_links l set uses = l.uses + 1
  where l.token_hash = p_hash and l.expires_at > now() and l.uses < 20
    and l.profile_id <> p_user and public.can_invite(l.profile_id)
  returning l.profile_id into inviter;
  if inviter is not null then
    update public.profiles set invited_by = inviter where id = p_user and invited_by is null;
  end if;
  return inviter;
end;
$$;
revoke execute on function public.claim_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_invite(text, uuid) to service_role;

-- The welcome step's redeem: an account whose join was counted when it was made only sends its
-- inviter the friend request; one without (made before this) counts the join here, as before.
create or replace function public.redeem_invite(p_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  inviter uuid;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select p.invited_by into inviter from public.profiles p where p.id = me;
  if inviter is null then
    update public.invite_links l set uses = l.uses + 1
    where l.token_hash = p_hash and l.expires_at > now() and l.uses < 20
      and l.profile_id <> me and public.can_invite(l.profile_id)
    returning l.profile_id into inviter;
    if inviter is null then
      raise exception 'This invite link no longer works' using errcode = 'P0001', hint = 'invite_gone';
    end if;
    update public.profiles set invited_by = inviter where id = me and invited_by is null;
  end if;
  return public.join_by_invite(inviter);
end;
$$;

-- Messages: moderated only once reported ---------------------------------------------------------

-- A moderator could act on any message by its number, and a removal copies the text into the
-- log, so any conversation could be read that way. Like a Friends post (moderator_may_open), a
-- message is a moderator's business only once someone reported it.
create or replace function public.moderate_message(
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
  if not exists (
    select 1 from public.reports r where r.target_type = 'message' and r.target_id = p_message::text
  ) then
    raise exception 'No such message';
  end if;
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
