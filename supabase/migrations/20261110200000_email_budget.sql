-- A daily send budget for Quire's own email, and a second chance for a replies email that
-- failed (docs/decisions.md, 2026-11-10).

-- How many emails Quire's sender has taken from today's budget (UTC days, as the provider's
-- daily quota counts them). Sign-in codes go through Supabase Auth and aren't counted here.
create table public.email_budget (
  day date primary key,
  sent int not null default 0 check (sent >= 0)
);
alter table public.email_budget enable row level security;
revoke all on public.email_budget from anon, authenticated;

-- Take up to p_want sends from today's budget of p_limit, and return how many were granted
-- (p_limit 0 or less: no budget, everything is granted). Concurrent senders queue on the row.
create function public.take_email_budget(p_want int, p_limit int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  used int;
  granted int;
begin
  if coalesce(p_want, 0) <= 0 then
    return 0;
  end if;
  if coalesce(p_limit, 0) <= 0 then
    return p_want;
  end if;
  insert into public.email_budget (day) values (today) on conflict do nothing;
  select sent into used from public.email_budget where day = today for update;
  granted := least(p_want, greatest(p_limit - used, 0));
  update public.email_budget set sent = used + granted where day = today;
  delete from public.email_budget where day < today - 30;
  return granted;
end;
$$;

-- Give back what was taken and not sent (nothing due, skipped, or failed). Near midnight UTC it
-- may go back to the new day rather than the one it came from; the budget is a guard, not an
-- invoice.
create function public.give_back_email_budget(p_count int) returns void
language sql security definer set search_path = '' as $$
  update public.email_budget set sent = greatest(sent - greatest(coalesce(p_count, 0), 0), 0)
  where day = (now() at time zone 'UTC')::date;
$$;

revoke execute on function public.take_email_budget(int, int) from public, anon, authenticated;
revoke execute on function public.give_back_email_budget(int) from public, anon, authenticated;
grant execute on function public.take_email_budget(int, int) to service_role;
grant execute on function public.give_back_email_budget(int) to service_role;

-- A replies email is claimed by stamping activity_emailed_at, and that stamp also marks where
-- the next email's items begin; a send that failed used to keep it, so that day's email was
-- lost. Now the claim keeps the stamp it replaced, and a failed send puts it back: one more try
-- half an hour later, then the email is given up until the next day (so an address that always
-- fails isn't tried every few minutes).
alter table public.account_settings
  add column activity_emailed_before timestamptz,
  add column activity_retry_at timestamptz;

create or replace function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    join public.profiles r on r.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and coalesce(s.activity_retry_at, '-infinity') <= now()
      and not public.is_placeholder_handle(r.handle::text)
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
    update public.account_settings s
    set activity_emailed_at = now(), activity_emailed_before = due.activity_emailed_at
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
       and public.can_view_post(p, c.user_id))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;

-- Put back the stamps of replies emails that failed, unless that person's email already had its
-- second try in the last day.
create function public.release_activity_emails(p_users uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.account_settings
  set activity_emailed_at = activity_emailed_before, activity_retry_at = now() + interval '30 minutes'
  where user_id = any (p_users)
    and coalesce(activity_retry_at, '-infinity') < now() - interval '1 day';
$$;
revoke execute on function public.release_activity_emails(uuid[]) from public, anon, authenticated;
grant execute on function public.release_activity_emails(uuid[]) to service_role;
