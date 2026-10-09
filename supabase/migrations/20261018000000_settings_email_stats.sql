-- Private account settings (interface language, email preferences), emails about new posts and
-- weekly digests, and statistics for writers.

-- Private settings ---------------------------------------------------------------------------------

-- Profiles are public; these aren't. One row per account, readable and writable by its owner only.
create table public.account_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Interface and email language; null until the person picks one (or signs up).
  locale text check (locale in ('en', 'ru', 'de', 'fr', 'it', 'es')),
  -- Email me when a blog I follow publishes (each blog can be muted on its own).
  email_new_posts boolean not null default true,
  -- The weekly digest: new posts from blogs I follow, and what's trending on Quire.
  digest_following boolean not null default false,
  digest_trending boolean not null default false,
  -- When the next digest is due (set by the database).
  digest_next_at timestamptz
);

alter table public.account_settings enable row level security;
create policy "people see their settings" on public.account_settings for select
  using ((select auth.uid()) = user_id);
create policy "people change their settings" on public.account_settings for update
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select on public.account_settings to authenticated;
grant update (locale, email_new_posts, digest_following, digest_trending)
  on public.account_settings to authenticated;

-- Digests go out on Monday mornings (08:00 UTC).
create function public.next_digest_at(p_after timestamptz default now()) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('week', p_after at time zone 'utc') + interval '7 days 8 hours') at time zone 'utc';
$$;

-- Runs as the database: people can't call next_digest_at themselves (nor need to).
create function public.schedule_digest() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wants boolean := new.digest_following or new.digest_trending;
  wanted boolean := false;
begin
  if tg_op = 'UPDATE' then
    wanted := old.digest_following or old.digest_trending;
  end if;
  if not wants then
    new.digest_next_at := null;
  elsif not wanted or new.digest_next_at is null then
    new.digest_next_at := public.next_digest_at();
  end if;
  return new;
end;
$$;

create trigger account_settings_schedule_digest before insert or update on public.account_settings
  for each row execute function public.schedule_digest();

-- Every account gets its row. Accounts that existed before email notifications never agreed to
-- them, so theirs start off; new accounts start with new-post emails on.
insert into public.account_settings (user_id, email_new_posts)
select id, false from public.profiles
on conflict do nothing;

create function public.create_account_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.account_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger profiles_create_settings after insert on public.profiles
  for each row execute function public.create_account_settings();

-- Blogs someone follows but doesn't want emails from. Private to them.
create table public.email_muted_blogs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, author_id)
);

alter table public.email_muted_blogs enable row level security;
create policy "people see their muted blogs" on public.email_muted_blogs for select
  using ((select auth.uid()) = user_id);
create policy "people mute blogs" on public.email_muted_blogs for insert
  with check ((select auth.uid()) = user_id);
create policy "people unmute blogs" on public.email_muted_blogs for delete
  using ((select auth.uid()) = user_id);
grant select, delete on public.email_muted_blogs to authenticated;
grant insert (user_id, author_id) on public.email_muted_blogs to authenticated;

-- New-post emails ----------------------------------------------------------------------------------

-- The outbox: one row per follower per post, due when the post goes live. Only the server reads it.
create table public.post_email_queue (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  send_after timestamptz not null,
  sent_at timestamptz,
  -- Claimed rows that actually went out (for the daily cap).
  delivered boolean not null default false,
  unique (recipient_id, post_id)
);

create index post_email_queue_due on public.post_email_queue (send_after, id) where sent_at is null;
create index post_email_queue_sent on public.post_email_queue (recipient_id, sent_at) where sent_at is not null;
alter table public.post_email_queue enable row level security;
-- No policies and no grants: the service role only.

-- Announcing a post now also queues its emails, and withdrawing or moving a scheduled post moves
-- them too.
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
  new.announced_at := now();
  return new;
end;
$$;

-- What's due, once (concurrent senders never get the same row). Everything is checked again at
-- sending time: the post is still public, the reader still follows and still wants the email,
-- nobody blocked anybody since, and nobody gets more than ten of these a day (the rest wait for
-- the digest). Rows that fail the checks are claimed too, and come back with deliver = false.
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
        and public.post_is_listed(p)
        and s.email_new_posts
        and u.email is not null
        and not public.is_suspended(c.recipient_id)
        and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
        and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
        and not public.is_blocked(c.recipient_id, p.author_id)
        and not public.is_blocked(p.author_id, c.recipient_id) as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    join public.account_settings s on s.user_id = c.recipient_id
    join auth.users u on u.id = c.recipient_id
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

create function public.mark_post_emails_delivered(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.post_email_queue set delivered = true where id = any (p_ids);
$$;

revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
revoke execute on function public.mark_post_emails_delivered(bigint[]) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;
grant execute on function public.mark_post_emails_delivered(bigint[]) to service_role;

-- Weekly digests ------------------------------------------------------------------------------------

-- Accounts whose digest is due, once each, with the next one scheduled a week on.
create function public.claim_digests(p_limit int default 50)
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
  where u.email is not null and not public.is_suspended(c.user_id);
$$;

-- What goes in someone's digest: new posts from blogs they follow (up to ten), and the week's
-- trending posts they haven't seen there (up to five). Nothing from blogs they stopped emails
-- from, from anyone they blocked or who blocked them, and nothing of their own.
create function public.digest_posts(p_user uuid, p_since timestamptz, p_following boolean, p_trending boolean)
returns table (
  section text,
  post_id uuid,
  title text,
  slug text,
  excerpt text,
  author_handle text,
  author_name text,
  live_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with followed as (
    select l.id, l.title, l.slug, l.excerpt, l.author_id, l.live_at
    from public.listed_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = p_user
    where p_following and l.live_at >= p_since
      and not exists (
        select 1 from public.email_muted_blogs m where m.user_id = p_user and m.author_id = l.author_id
      )
      and not public.is_blocked(p_user, l.author_id)
      and not public.is_blocked(l.author_id, p_user)
    order by l.view_count desc, l.live_at desc
    limit 10
  ),
  trending as (
    select t.id, t.title, t.slug, t.excerpt, t.author_id, t.live_at
    from public.trending_posts t
    where p_trending and t.live_at >= now() - interval '7 days'
      and t.author_id <> p_user
      and t.id not in (select id from followed)
      and not exists (
        select 1 from public.email_muted_blogs m where m.user_id = p_user and m.author_id = t.author_id
      )
      and not public.is_blocked(p_user, t.author_id)
      and not public.is_blocked(t.author_id, p_user)
    order by t.score desc
    limit 5
  )
  select x.section, x.id, x.title, x.slug, x.excerpt, a.handle::text, nullif(a.display_name, ''), x.live_at
  from (
    select 'following' as section, f.*, 0 as part from followed f
    union all
    select 'trending', t.*, 1 from trending t
  ) x
  join public.profiles a on a.id = x.author_id
  order by x.part, x.live_at desc;
$$;

revoke execute on function public.claim_digests(int) from public, anon, authenticated;
revoke execute on function public.digest_posts(uuid, timestamptz, boolean, boolean) from public, anon, authenticated;
grant execute on function public.claim_digests(int) to service_role;
grant execute on function public.digest_posts(uuid, timestamptz, boolean, boolean) to service_role;

-- Statistics for writers -----------------------------------------------------------------------------

-- The signed-in writer's numbers over the last p_days days (7 to 365), with the period before for
-- comparison. Views are distinct readers per post per day; engagement counts other people only.
create function public.writer_stats(p_days int default 30) returns jsonb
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
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since),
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

grant execute on function public.writer_stats(int) to authenticated;
