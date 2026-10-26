-- What the Digital Services Act asks of a site that hosts other people's writing, in the
-- database so it can't be skipped: a decision that restricts someone names the rule it rests on
-- and a reason (Art. 17, the statement of reasons); "illegal content" is its own report reason,
-- explained and made in good faith (Art. 16 (2)); and every reporter hears the outcome
-- (Art. 16 (5)).

-- Reports -------------------------------------------------------------------------------------

alter table public.reports drop constraint reports_reason_check;
alter table public.reports add constraint reports_reason_check check (
  reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'illegal', 'other')
);
-- A notice of illegal content says why (which law, if known) and is made in good faith.
alter table public.reports add column good_faith boolean not null default false;
alter table public.reports add constraint reports_illegal_explained check (
  reason <> 'illegal' or (char_length(details) >= 10 and good_faith)
);
grant insert (good_faith) on public.reports to authenticated;

-- The rule a decision rests on ---------------------------------------------------------------
-- One of the Content rules' sections (the same names as the report reasons), or '' for
-- decisions that restrict nothing: restoring, dismissing, lifting.

alter table public.moderation_actions add column rule text not null default '' check (
  rule in ('', 'spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'illegal', 'other')
);
alter table public.suspensions add column rule text not null default '' check (
  rule in ('', 'spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'illegal', 'other')
);
grant select (rule) on public.suspensions to authenticated;
alter table public.posts add column moderation_rule text not null default '' check (
  moderation_rule in ('', 'spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'illegal', 'other')
);

-- Notices carry the rule next to the reason ------------------------------------------------------

drop function public.notify_moderation(uuid, text, uuid, bigint, text);
create function public.notify_moderation(
  p_recipient uuid,
  p_kind text,
  p_post uuid,
  p_comment bigint,
  p_reason text,
  p_rule text default ''
) returns void
language sql security definer set search_path = '' as $$
  -- The actor is the recipient: moderators act as "Quire", not as themselves.
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, data)
  select p_recipient, p_recipient, p_kind, p_post, p_comment,
    jsonb_build_object('reason', left(coalesce(p_reason, ''), 500), 'rule', coalesce(p_rule, ''))
  where p_recipient is not null;
$$;
revoke execute on function public.notify_moderation(uuid, text, uuid, bigint, text, text)
  from public, anon, authenticated;

-- Reporters hear the outcome, from Quire (the recipient stands as the actor, like moderation
-- notices), so the self-notification check allows these two kinds too.
alter table public.notifications drop constraint notifications_check;
alter table public.notifications add constraint notifications_check check (
  recipient_id <> actor_id
  or kind in ('post_hidden', 'post_restored', 'post_pending', 'comment_removed',
              'comment_restored', 'comment_pending', 'account_suspended', 'account_restored',
              'report_resolved', 'report_dismissed')
);

-- Closing reports tells each reporter: acted on (resolved) or found in order (dismissed). The
-- notice points at the post when it still exists; the reporter's own report is not shown back.
create or replace function public.close_reports(p_type text, p_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  post_ref uuid;
  comment_ref bigint;
begin
  if p_type = 'post'
     and p_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.id into post_ref from public.posts p where p.id = p_id::uuid;
  elsif p_type = 'comment' and p_id ~ '^[1-9][0-9]{0,17}$' then
    select c.id, c.post_id into comment_ref, post_ref from public.comments c
    where c.id = p_id::bigint;
  end if;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, data)
  select r.reporter_id, r.reporter_id,
    case when p_status = 'resolved' then 'report_resolved' else 'report_dismissed' end,
    post_ref, comment_ref, jsonb_build_object('target', p_type)
  from public.reports r
  where r.target_type = p_type and r.target_id = p_id and r.status = 'open';
  update public.reports set status = p_status
  where target_type = p_type and target_id = p_id and status = 'open';
end;
$$;

-- Decisions that restrict need a reason, and may name the rule -----------------------------------

create function public.check_statement(p_restricts boolean, p_reason text, p_rule text) returns void
language plpgsql set search_path = '' as $$
begin
  if coalesce(p_rule, '') not in
     ('', 'spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'illegal', 'other') then
    raise exception 'Unknown rule' using errcode = 'P0001';
  end if;
  if p_restricts and left(trim(coalesce(p_reason, '')), 500) = '' then
    raise exception 'A reason is needed' using errcode = 'P0001', hint = 'reason_needed';
  end if;
end;
$$;
revoke execute on function public.check_statement(boolean, text, text) from public, anon, authenticated;

drop function public.moderate_post(uuid, boolean, text);
create function public.moderate_post(
  p_post uuid, p_hide boolean, p_reason text default '', p_rule text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_state text;
  author uuid;
  why text := left(coalesce(p_reason, ''), 500);
  rule text := coalesce(p_rule, '');
begin
  perform public.require_moderator();
  perform public.check_statement(p_hide, why, rule);
  select moderation, author_id into current_state, author from public.posts
  where id = p_post for update;
  if not found then
    raise exception 'No such post';
  end if;
  if p_hide then
    update public.posts set moderation = 'removed', moderation_reason = why, moderation_rule = rule
    where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, rule)
    values ((select auth.uid()), 'hide_post', 'post', p_post::text, why, rule);
    perform public.close_reports('post', p_post::text, 'resolved');
    if current_state <> 'removed' then
      perform public.notify_moderation(author, 'post_hidden', p_post, null, why, rule);
    end if;
  elsif current_state = 'visible' then
    -- Nothing to restore: this just clears the reports.
    perform public.close_reports('post', p_post::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'post', p_post::text, why);
  else
    update public.posts set moderation = 'visible', moderation_reason = '', moderation_rule = ''
    where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'restore_post', 'post', p_post::text, why);
    perform public.close_reports('post', p_post::text, 'dismissed');
    perform public.notify_moderation(author, 'post_restored', p_post, null, why);
  end if;
end;
$$;
revoke execute on function public.moderate_post(uuid, boolean, text, text) from public, anon;
grant execute on function public.moderate_post(uuid, boolean, text, text) to authenticated;

drop function public.take_down_comment(bigint, text, uuid, text, text);
create function public.take_down_comment(
  p_comment bigint, p_state text, p_moderator uuid, p_action text, p_reason text, p_rule text default ''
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
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, rule, snapshot)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500),
            coalesce(p_rule, ''),
            case when c.deleted_at is null then jsonb_build_object('body', c.body) end);
    update public.comments set moderation = p_state, body = '' where id = p_comment;
  elsif c.moderation <> p_state then
    update public.comments set moderation = p_state where id = p_comment;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, rule)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500),
            coalesce(p_rule, ''));
  end if;
  return c.author_id;
end;
$$;
revoke execute on function public.take_down_comment(bigint, text, uuid, text, text, text)
  from public, anon, authenticated;

drop function public.moderate_comment(bigint, boolean, text);
create function public.moderate_comment(
  p_comment bigint, p_remove boolean, p_reason text default '', p_rule text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
  saved jsonb;
  why text := left(coalesce(p_reason, ''), 500);
  rule text := coalesce(p_rule, '');
begin
  perform public.require_moderator();
  perform public.check_statement(p_remove, why, rule);
  select * into c from public.comments where id = p_comment;
  if not found then
    raise exception 'No such comment';
  end if;
  if p_remove then
    perform public.take_down_comment(p_comment, 'removed', (select auth.uid()), 'remove_comment', why, rule);
    perform public.close_reports('comment', p_comment::text, 'resolved');
    if c.moderation <> 'removed' then
      perform public.notify_moderation(c.author_id, 'comment_removed', c.post_id, p_comment, why, rule);
    end if;
    return;
  end if;
  if c.moderation = 'visible' then
    perform public.close_reports('comment', p_comment::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'comment', p_comment::text, why);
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
  values ((select auth.uid()), 'restore_comment', 'comment', p_comment::text, why);
  perform public.close_reports('comment', p_comment::text, 'dismissed');
  if c.author_id is not null then
    perform public.notify_moderation(c.author_id, 'comment_restored', c.post_id, p_comment, why);
  end if;
end;
$$;
revoke execute on function public.moderate_comment(bigint, boolean, text, text) from public, anon;
grant execute on function public.moderate_comment(bigint, boolean, text, text) to authenticated;

drop function public.suspend_account(uuid, timestamptz, text, boolean);
create function public.suspend_account(
  p_user uuid,
  p_until timestamptz,
  p_reason text default '',
  p_remove_comments boolean default false,
  p_rule text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_until timestamptz;
  active boolean;
  why text := left(coalesce(p_reason, ''), 500);
  rule text := coalesce(p_rule, '');
  comment_id bigint;
begin
  perform public.require_moderator();
  perform public.check_statement(true, why, rule);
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
  insert into public.suspensions (profile_id, until, reason, rule, created_by)
  values (p_user, p_until, why, rule, (select auth.uid()))
  on conflict (profile_id) do update
    set until = excluded.until, reason = excluded.reason, rule = excluded.rule,
        created_by = excluded.created_by, created_at = now();
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, rule, snapshot)
  values ((select auth.uid()), 'suspend', 'profile', p_user::text, why, rule,
          jsonb_build_object('until', p_until, 'removed_comments', p_remove_comments));
  if p_remove_comments then
    for comment_id in
      select id from public.comments
      where author_id = p_user and moderation = 'visible' and deleted_at is null
    loop
      perform public.take_down_comment(comment_id, 'removed', (select auth.uid()), 'remove_comment', why, rule);
      perform public.close_reports('comment', comment_id::text, 'resolved');
    end loop;
  end if;
  perform public.close_reports('profile', p_user::text, 'resolved');
  perform public.notify_moderation(p_user, 'account_suspended', null, null, why, rule);
end;
$$;
revoke execute on function public.suspend_account(uuid, timestamptz, text, boolean, text) from public, anon;
grant execute on function public.suspend_account(uuid, timestamptz, text, boolean, text) to authenticated;
