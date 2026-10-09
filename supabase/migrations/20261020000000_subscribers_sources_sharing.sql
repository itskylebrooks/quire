-- Email subscribers without accounts, retries for the email outbox, where readers come from,
-- drafts shared by link, and a daily email about replies.

-- Email subscribers -------------------------------------------------------------------------------

-- People who follow a blog by email alone. The server owns these rows (no client grants):
-- subscribing, confirming and unsubscribing all go through signed links.
create table public.email_subscribers (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  email citext not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  locale text not null default 'en' check (locale in ('en', 'ru', 'de', 'fr', 'it', 'es')),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (author_id, email)
);

create index email_subscribers_by_author on public.email_subscribers (author_id) where confirmed_at is not null;
alter table public.email_subscribers enable row level security;

-- Writers see how many people subscribed by email (never who).
create function public.email_subscriber_count(p_author uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.email_subscribers
  where author_id = p_author and confirmed_at is not null and p_author = (select auth.uid());
$$;
grant execute on function public.email_subscriber_count(uuid) to authenticated;

-- The outbox now also addresses subscribers, and remembers failed attempts.
alter table public.post_email_queue
  alter column recipient_id drop not null,
  add column subscriber_id uuid references public.email_subscribers (id) on delete cascade,
  add column attempts int not null default 0,
  add constraint post_email_queue_one_addressee check ((recipient_id is null) <> (subscriber_id is null));
create unique index post_email_queue_subscriber_post on public.post_email_queue (subscriber_id, post_id)
  where subscriber_id is not null;

-- Announcing a post queues emails for confirmed subscribers too.
create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status in ('draft', 'hidden') then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id);
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not exists (
      select 1 from public.email_muted_blogs m
      where m.user_id = f.follower_id and m.author_id = new.author_id
    )
    and not public.is_blocked(f.follower_id, new.author_id)
  on conflict do nothing;
  insert into public.post_email_queue (subscriber_id, post_id, send_after)
  select es.id, new.id, goes_live_at
  from public.email_subscribers es
  where es.author_id = new.author_id and es.confirmed_at is not null
  on conflict do nothing;
  new.announced_at := now();
  return new;
end;
$$;

-- Claiming covers both kinds of addressee. Subscribers get the same checks that make sense for
-- them (still confirmed, post still public, not stale, at most ten a day).
drop function public.claim_post_emails(int);
create function public.claim_post_emails(p_limit int default 100)
returns table (
  id bigint,
  deliver boolean,
  email text,
  locale text,
  recipient_id uuid,
  subscriber_id uuid,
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
    returning q.id, q.recipient_id, q.subscriber_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name,
      coalesce(u.email::text, es.email::text) as email,
      coalesce(s.locale, es.locale) as locale,
      c.send_after > now() - interval '2 days'
        and public.post_is_listed(p)
        and case
          when c.recipient_id is not null then
            s.email_new_posts
            and u.email is not null
            and not public.is_suspended(c.recipient_id)
            and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
            and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
            and not public.is_blocked(c.recipient_id, p.author_id)
            and not public.is_blocked(p.author_id, c.recipient_id)
          else es.confirmed_at is not null
        end as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
    left join public.email_subscribers es on es.id = c.subscriber_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.subscriber_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.delivered and e.sent_at > now() - interval '1 day'
          and e.recipient_id is not distinct from k.recipient_id
          and e.subscriber_id is not distinct from k.subscriber_id) as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.subscriber_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id,
    r.author_handle, nullif(r.display_name, '')
  from ranked r;
$$;
revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;

-- A send that failed goes back in the queue, later each time: 10, 20, 40, 80 minutes, then
-- a fifth and last try. Digests that failed come back in half an hour.
create function public.release_post_emails(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.post_email_queue
  set sent_at = null, attempts = attempts + 1,
      send_after = now() + interval '10 minutes' * power(2, attempts)
  where id = any (p_ids) and attempts < 4;
$$;
create function public.retry_digests(p_users uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.account_settings set digest_next_at = now() + interval '30 minutes'
  where user_id = any (p_users);
$$;
revoke execute on function public.release_post_emails(bigint[]) from public, anon, authenticated;
revoke execute on function public.retry_digests(uuid[]) from public, anon, authenticated;
grant execute on function public.release_post_emails(bigint[]) to service_role;
grant execute on function public.retry_digests(uuid[]) to service_role;

-- Where readers come from ---------------------------------------------------------------------------

-- Set by the server from the Referer and a `from` parameter in Quire's own links.
alter table public.post_view_events add column source text not null default 'direct'
  check (source in ('direct', 'quire', 'search', 'social', 'email', 'link'));

drop function public.record_view(uuid, text);
create function public.record_view(p_post_id uuid, p_viewer text, p_source text default 'direct') returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_open(p)
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_view(uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text, text) to service_role;

-- Stats gain the breakdown by source.
create or replace function public.writer_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  since date := current_date - (span - 1);
  before date := current_date - (2 * span - 1);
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
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before and created_at < since),
    'subscribers', (select count(*) from public.email_subscribers where author_id = me and confirmed_at is not null),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since),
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
      from generate_series(since, current_date, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select created_at::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since group by 1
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

-- Drafts shared by link ------------------------------------------------------------------------------

-- A long random key the author hands out; anyone with it can read the preview. Null: not shared.
alter table public.posts add column share_key text check (share_key ~ '^[A-Za-z0-9_-]{22,64}$');
grant update (share_key) on public.posts to authenticated;

-- Replies by email -----------------------------------------------------------------------------------

-- A daily email about replies, comments and mentions that weren't read in the app. Accounts from
-- before never agreed to it, so theirs start off.
alter table public.account_settings
  add column email_activity boolean not null default false,
  add column activity_emailed_at timestamptz;
alter table public.account_settings alter column email_activity set default true;
grant update (email_activity) on public.account_settings to authenticated;

-- People due an activity email: they want one, haven't had one for a day, and have unread
-- replies at least a quarter of an hour old (someone reading along in the app isn't emailed).
-- Each person is claimed once, with everything unread since their last one.
create function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where s.email_activity and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and n.kind in ('comment', 'reply', 'mention')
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
    returning s.user_id, s.locale, due.activity_emailed_at as since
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
       and n.kind in ('comment', 'reply', 'mention')
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.post_is_open(p))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;
revoke execute on function public.claim_activity_emails(int) from public, anon, authenticated;
grant execute on function public.claim_activity_emails(int) to service_role;
