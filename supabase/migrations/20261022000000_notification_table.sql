-- Notification settings as a table: what happened, by email and by push. Mentions get their own
-- email switch (they shared one with comments and replies); both still arrive in the one daily
-- email about things not seen in the app.

alter table public.account_settings add column email_mentions boolean not null default true;
-- Existing accounts keep what they had.
update public.account_settings set email_mentions = email_activity;
grant update (email_mentions) on public.account_settings to authenticated;

create or replace function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and ((s.email_activity and n.kind in ('comment', 'reply'))
            or (s.email_mentions and n.kind = 'mention'))
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since, due.email_activity,
      due.email_mentions
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and ((c.email_activity and n.kind in ('comment', 'reply'))
         or (c.email_mentions and n.kind = 'mention'))
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.post_is_open(p))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;
