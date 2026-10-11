-- Quire emails accounts only. Readers without one could follow a blog by email (an address,
-- confirmed from the inbox); that's gone, and so are the addresses it collected: nobody stays on
-- a list they can't see or manage from an account. Reading without an account is still RSS.
--
-- And an account is one that finished signing up. Asking for a sign-in code makes one on a
-- temporary handle (user-<16 hex>) before anyone has shown they own the address, so:
-- - nobody else sees it: public, a new row after asking for a code told anyone whether the
--   address already had an account, and handed out a handle to @mention;
-- - no email from Quire reaches it: a mention of that handle sent the address a daily replies
--   email, though whoever typed it in may not own it.

drop policy "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select
  using (not public.is_placeholder_handle(handle::text) or id = (select auth.uid()));

-- New posts reach followers alone.
create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
  from_quire boolean := exists (select 1 from public.profiles where id = new.author_id and official);
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and not public.is_friend(new.author_id, q.recipient_id);
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  -- Quire's own updates reach everyone through the follow it starts with: the feed and the bell,
  -- never a browser notification (marked as pushed) nor an email.
  insert into public.notifications
    (recipient_id, actor_id, kind, post_id, created_at, visible_at, pushed_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at,
    case when from_quire then now() end
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and not from_quire
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  new.announced_at := now();
  return new;
end;
$$;

-- The outbox addresses accounts again, and only accounts.
drop function public.claim_post_emails(int);
delete from public.post_email_queue where subscriber_id is not null;
alter table public.post_email_queue
  drop constraint post_email_queue_one_addressee,
  drop column subscriber_id,
  alter column recipient_id set not null;

create function public.claim_post_emails(p_limit int default 100)
returns table (
  id bigint,
  deliver boolean,
  email text,
  locale text,
  recipient_id uuid,
  post_id uuid,
  post_title text,
  post_slug text,
  post_excerpt text,
  author_id uuid,
  author_handle text,
  author_name text
)
language sql security definer set search_path = '' as $$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name, u.email::text as email, s.locale,
      c.send_after > now() - interval '2 days'
        and public.post_is_live(p)
        and public.can_view_post(p, c.recipient_id)
        and s.email_new_posts
        and u.email is not null
        and not public.is_placeholder_handle(rp.handle::text)
        and not public.is_suspended(c.recipient_id)
        and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
        and not public.is_blocked(c.recipient_id, p.author_id)
        and not public.is_blocked(p.author_id, c.recipient_id) as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.profiles rp on rp.id = c.recipient_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.recipient_id = k.recipient_id and e.delivered
          and e.sent_at > now() - interval '1 day') as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id, r.author_handle,
    nullif(r.display_name, '')
  from ranked r;
$$;
revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;

create or replace function public.claim_digests(p_limit int default 50)
returns table (
  user_id uuid,
  email text,
  locale text,
  following boolean,
  trending boolean,
  since timestamptz
)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.digest_next_at from public.account_settings s
    where s.digest_next_at <= now() and (s.digest_following or s.digest_trending)
    order by s.digest_next_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ),
  claimed as (
    update public.account_settings s set digest_next_at = public.next_digest_at(now())
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, s.digest_following, s.digest_trending, due.digest_next_at
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'), c.digest_following, c.digest_trending,
    greatest(c.digest_next_at - interval '7 days', now() - interval '14 days')
  from claimed c
  join auth.users u on u.id = c.user_id
  join public.profiles r on r.id = c.user_id
  where u.email is not null and not public.is_suspended(c.user_id)
    and not public.is_placeholder_handle(r.handle::text);
$$;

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
       and public.can_view_post(p, c.user_id))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;

-- Stats lose the subscriber count; the addresses go.
create or replace function public.writer_stats(p_days int default 30, p_time_zone text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  tz text := public.safe_time_zone(p_time_zone);
  -- The writer's own today, and the midnights that start each period there.
  today date := (now() at time zone tz)::date;
  since date := today - (span - 1);
  before date := today - (2 * span - 1);
  since_at timestamptz := since::timestamp at time zone tz;
  before_at timestamptz := before::timestamp at time zone tz;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', span,
    'views', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= since),
    'views_before', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= before and v.viewed_on < since),
    'followers', (select count(*) from public.follows where followee_id = me),
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since_at),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before_at and created_at < since_at),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since_at),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since_at),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since_at),
    'sources', coalesce((
      select jsonb_object_agg(x.source, x.n)
      from (
        select v.source, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since
        group by v.source
      ) x
    ), '{}'::jsonb),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'views', coalesce(v.n, 0), 'followers', coalesce(f.n, 0)) order by g.day)
      from generate_series(since, today, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select (created_at at time zone tz)::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since_at group by 1
      ) f on f.day = g.day::date
    ),
    'posts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.views desc, t.total_views desc)
      from (
        select p.id, p.title, p.slug, p.published_at as live_at, p.view_count as total_views,
          (select count(*) from public.post_view_events v where v.post_id = p.id and v.viewed_on >= since) as views,
          (select count(*) from public.reactions r where r.post_id = p.id and r.user_id <> me) as reactions,
          (select count(*) from public.comments c where c.post_id = p.id and c.author_id <> me and c.deleted_at is null) as comments,
          (select count(*) from public.reposts rp where rp.post_id = p.id and rp.user_id <> me) as reposts
        from public.posts p
        where p.author_id = me and p.published_at is not null and p.status <> 'draft'
        order by views desc, p.view_count desc
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

drop function public.email_subscriber_count(uuid);
drop table public.email_subscribers;
