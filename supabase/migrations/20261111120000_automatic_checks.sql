-- Automatic checks without AI (docs/decisions.md, 2026-11-11). Links in posts, comments and
-- profiles are checked against a list of sites moderators block, against Google Web Risk's lists
-- of phishing and malware (when the key is set), and against a few spam rules: short links from
-- new accounts, links in comments from accounts a day or two old, the same site again and again.
-- What fails is held, not removed: hidden until a moderator looks, like content several readers
-- report, with a notice to the writer. Every lasting decision stays a person's. And new accounts
-- wait a few days before their posts show in Explore and Topics.
--
-- The checks themselves run in the app (src/features/screening), because Web Risk is an HTTP
-- API. Triggers put everything new or changed into a queue, so content written past the app's
-- own forms (straight through the API) is checked too, by the next sweep.

-- New accounts wait ------------------------------------------------------------------------------

-- Whether an account is old enough for Explore, Topics and Trending. Not security definer, so
-- the planner can inline it; created_at is readable by everyone.
create function public.is_settled(p_profile uuid) returns boolean
language sql stable as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_profile and p.created_at < now() - interval '3 days'
  );
$$;
revoke execute on function public.is_settled(uuid) from public, anon, authenticated, service_role;
grant execute on function public.is_settled(uuid) to anon, authenticated, service_role;

-- Topics (the Home tab and each topic's page), Explore's post search and suggested blogs, and
-- Trending leave new accounts out. Their posts are on their blog and in their followers' feeds
-- from the start, and blog search still finds them by name: friends have to be able to.
create or replace function public.topics_feed(p_offset int default 0, p_limit int default 20)
returns table (post_id uuid, topic text, score float8)
language sql stable security invoker as $$
  with mine as (
    select tf.topic, t.position
    from public.topic_follows tf
    join public.topics t on t.slug = tf.topic
    where tf.user_id = (select auth.uid())
  ),
  -- A post in several followed topics is listed once, under the first of them.
  tagged as (
    select distinct on (pt.post_id) pt.post_id, pt.topic
    from public.post_topics pt
    join mine on mine.topic = pt.topic
    order by pt.post_id, mine.position
  ),
  scored as materialized (
    select l.id, l.author_id, tg.topic,
      public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters)
        / power(public.ranking_age(l.live_at, l.word_count), 1.3) as raw
    from tagged tg
    join public.listed_posts l on l.id = tg.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '90 days'
      and l.ranked
      and public.is_settled(l.author_id)
      and l.author_id is distinct from (select auth.uid())
      and not public.blocked_with_me(l.author_id)
  )
  select s.id, s.topic,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 3 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.topic_posts(
  p_topic text,
  p_sort text default 'top',
  p_offset int default 0,
  p_limit int default 20
) returns table (post_id uuid, score float8)
language plpgsql stable security invoker as $$
begin
  if p_sort = 'latest' then
    return query
    select l.id, extract(epoch from l.live_at)::float8
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic = p_topic and not public.blocked_with_me(l.author_id)
      and public.is_settled(l.author_id)
    order by l.live_at desc, l.id desc
    offset least(greatest(p_offset, 0), 1000)
    limit least(greatest(p_limit, 1), 50);
    return;
  end if;
  return query
  with scored as materialized (
    select l.id, l.author_id,
      (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.3) as raw
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where pt.topic = p_topic and l.live_at > now() - interval '90 days'
      and not public.blocked_with_me(l.author_id)
      and public.is_settled(l.author_id)
  )
  select s.id,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 2 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
end;
$$;

create or replace function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
    and not public.blocked_with_me(l.author_id)
    and public.is_settled(l.author_id)
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.suggested_blogs(p_limit int default 5)
returns table (profile_id uuid, reason text, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  mutual as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    where f.follower_id in (select id from followed)
    group by f.followee_id
    order by n desc limit 200
  ),
  topical as (
    select l.author_id as id, count(*)::int as n
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '90 days'
    group by l.author_id
    order by n desc limit 200
  ),
  popular as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    group by f.followee_id
    order by n desc limit 200
  ),
  recent as (
    select l.author_id as id from public.listed_posts l
    where l.live_at > now() - interval '30 days'
    group by l.author_id
    order by max(l.live_at) desc limit 200
  ),
  candidates as (
    select id from mutual union select id from topical union select id from popular
    union select id from recent
  ),
  scored as (
    select c.id,
      coalesce((select n from mutual m where m.id = c.id), 0) as mutual,
      coalesce((select n from topical t where t.id = c.id), 0) as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
    join public.profiles p on p.id = c.id
    where c.id is distinct from (select id from me)
      and c.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not p.official -- Everyone starts out following Quire; it isn't a suggestion.
      and not public.blocked_with_me(c.id)
      and public.is_settled(c.id) -- New accounts wait a few days (see is_settled).
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  where s.last_post is not null -- Only blogs with something to read (listed, so not suspended).
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

-- The moderators' Ranking tab shows what Trending can rank, so new accounts are left out there too.
create or replace function public.ranking_breakdown(p_limit int default 20)
returns table (
  post_id uuid, title text, slug text, author_id uuid, live_at timestamptz, word_count int,
  views int, reads int, reactors int, commenters int, reposters int,
  interest float8, age_hours float8, slowness float8, score float8, ranked boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  with scored as (
    select l.id, l.title, l.slug, l.author_id, l.live_at, l.word_count, l.view_count, l.read_count,
      e.reactors, e.commenters, e.reposters, l.ranked,
      public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters) as interest,
      public.ranking_age(l.live_at, l.word_count) as age
    from public.listed_posts l
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '30 days'
      and public.is_settled(l.author_id)
  ),
  placed as (
    select s.*, s.interest / power(s.age, 1.5) as raw from scored s
  )
  select p.id, p.title, p.slug, p.author_id, p.live_at, p.word_count, p.view_count, p.read_count,
    p.reactors, p.commenters, p.reposters, p.interest,
    (greatest(extract(epoch from (now() - p.live_at)), 0) / 3600)::float8, public.fade_slowness(p.word_count),
    p.raw * power(0.5, least(row_number() over (partition by p.author_id order by p.raw desc) - 1, 30)),
    p.ranked
  from placed p
  order by p.ranked, 15 desc
  limit least(greatest(p_limit, 1), 100);
end;
$$;

create or replace function public.trending_scores()
returns table (
  id uuid, author_id uuid, slug text, status text, title text, excerpt text, preview_image_url text,
  preview_description text, pinned boolean, pin_color text, view_count int, published_at timestamptz,
  scheduled_at timestamptz, live_at timestamptz, search_vector tsvector, word_count int,
  edited_at timestamptz, read_count int, ranked boolean, raw float8, score float8
)
language sql stable security definer set search_path = '' as $$
  with suspended as materialized (
    select s.profile_id from public.suspensions s where s.until is null or s.until > now()
  ),
  blocked as materialized (
    select b.blocked_id as other from public.blocks b where b.blocker_id = (select auth.uid())
    union
    select b.blocker_id from public.blocks b where b.blocked_id = (select auth.uid())
  ),
  recent as materialized (
    select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
      p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
      p.published_at as live_at, p.search_vector, p.word_count, p.edited_at, p.read_count, p.ranked
    from public.posts p
    where p.published_at > now() - interval '30 days'
      and p.status in ('published', 'scheduled')
      and (p.status = 'published' or p.scheduled_at <= now())
      and p.moderation = 'visible'
      and p.audience = 'public'
      and p.ranked
      and public.is_settled(p.author_id)
      and p.author_id not in (select profile_id from suspended)
      and p.author_id not in (select other from blocked)
  ),
  reactors as (
    select r.post_id, count(distinct r.user_id)::int as n
    from public.reactions r join recent x on x.id = r.post_id
    where r.user_id <> x.author_id and r.user_id not in (select profile_id from suspended)
    group by r.post_id
  ),
  commenters as (
    select c.post_id, count(distinct c.author_id)::int as n
    from public.comments c join recent x on x.id = c.post_id
    where c.author_id <> x.author_id and c.deleted_at is null and c.moderation = 'visible'
      and c.author_id not in (select profile_id from suspended)
    group by c.post_id
  ),
  reposters as (
    select rp.post_id, count(*)::int as n
    from public.reposts rp join recent x on x.id = rp.post_id
    where rp.user_id not in (select profile_id from suspended)
    group by rp.post_id
  ),
  scored as (
    select x.*,
      public.post_interest(x.view_count, x.read_count, coalesce(r.n, 0), coalesce(c.n, 0), coalesce(rp.n, 0))
        / power(public.ranking_age(x.live_at, x.word_count), 1.5) as raw
    from recent x
    left join reactors r on r.post_id = x.id
    left join commenters c on c.post_id = x.id
    left join reposters rp on rp.post_id = x.id
  )
  select s.*,
    s.raw * power(0.5, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30))
  from scored s;
$$;


-- Sites moderators block ---------------------------------------------------------------------------

-- A domain covers its subdomains: blocking example.com blocks www.example.com and shop.example.com.
create table public.blocked_sites (
  domain text primary key check (
    char_length(domain) <= 253 and domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$'
  ),
  note text not null default '' check (char_length(note) <= 200),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.blocked_sites enable row level security;
revoke all on public.blocked_sites from anon, authenticated;

create function public.blocked_sites_list()
returns table (domain text, note text, added_by_handle text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  select s.domain, s.note, p.handle::text, s.created_at
  from public.blocked_sites s
  left join public.profiles p on p.id = s.added_by
  order by s.domain;
end;
$$;

-- What's already out there isn't checked again: the block applies to what's written from now on.
create function public.block_site(p_domain text, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  site text := regexp_replace(lower(trim(coalesce(p_domain, ''))), '^www\.', '');
begin
  perform public.require_moderator();
  insert into public.blocked_sites (domain, note, added_by)
  values (site, left(trim(coalesce(p_note, '')), 200), (select auth.uid()))
  on conflict (domain) do update set note = excluded.note;
end;
$$;

create function public.unblock_site(p_domain text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  delete from public.blocked_sites where domain = lower(trim(coalesce(p_domain, '')));
end;
$$;

revoke execute on function public.blocked_sites_list() from public, anon, authenticated, service_role;
revoke execute on function public.block_site(text, text) from public, anon, authenticated, service_role;
revoke execute on function public.unblock_site(text) from public, anon, authenticated, service_role;
grant execute on function public.blocked_sites_list() to authenticated, service_role;
grant execute on function public.block_site(text, text) to authenticated, service_role;
grant execute on function public.unblock_site(text) to authenticated, service_role;

-- What waits to be checked -------------------------------------------------------------------------

create table public.screening_queue (
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id text not null check (target_id ~ '^[0-9a-f-]{1,64}$'),
  queued_at timestamptz not null default now(),
  primary key (target_type, target_id)
);
alter table public.screening_queue enable row level security;
revoke all on public.screening_queue from anon, authenticated;
create index screening_queue_oldest on public.screening_queue (queued_at);

-- Posts once they're out (published or scheduled) and whenever their words change; comments when
-- written or edited; profiles when their links change. Moderators' decisions change the state,
-- not the words, so restoring something doesn't queue it again.
create function public.queue_screening() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target text;
begin
  if tg_table_name = 'posts' then
    if new.status <> 'draft' and new.moderation = 'visible'
       and (tg_op = 'INSERT' or old.status = 'draft' or old.title is distinct from new.title
            or old.content is distinct from new.content) then
      target := new.id::text;
    end if;
  elsif tg_table_name = 'comments' then
    if new.body <> '' and new.moderation = 'visible' and new.deleted_at is null
       and (tg_op = 'INSERT' or (old.body is distinct from new.body
                                 and old.moderation = new.moderation)) then
      target := new.id::text;
    end if;
  elsif cardinality(new.links) > 0
        and (tg_op = 'INSERT' or old.links is distinct from new.links) then
    target := new.id::text;
  end if;
  if target is not null then
    insert into public.screening_queue (target_type, target_id)
    values (case tg_table_name when 'posts' then 'post' when 'comments' then 'comment' else 'profile' end,
            target)
    on conflict (target_type, target_id) do update set queued_at = now();
  end if;
  return null;
end;
$$;
revoke execute on function public.queue_screening() from public, anon, authenticated, service_role;
grant execute on function public.queue_screening() to anon, authenticated, service_role;

create trigger posts_screening after insert or update of status, title, content on public.posts
  for each row execute function public.queue_screening();
create trigger comments_screening after insert or update of body on public.comments
  for each row execute function public.queue_screening();
create trigger profiles_screening after update of links on public.profiles
  for each row execute function public.queue_screening();

-- Web Risk: answers kept, and a monthly cap ----------------------------------------------------------

-- Each address is asked about once: a threat until Google's own expiry, a clean answer for a day.
create table public.link_verdicts (
  url text primary key check (char_length(url) <= 2048),
  threat text not null default '' check (char_length(threat) <= 200),
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table public.link_verdicts enable row level security;
revoke all on public.link_verdicts from anon, authenticated;
create index link_verdicts_expiry on public.link_verdicts (expires_at);

-- Lookups this month (UTC), so the free tier is never passed: past the cap, links get only
-- Quire's own rules until the month turns.
create table public.link_check_usage (
  month date primary key,
  calls int not null default 0 check (calls >= 0)
);
alter table public.link_check_usage enable row level security;
revoke all on public.link_check_usage from anon, authenticated;

-- Take one lookup from this month's p_limit; false when it's used up.
create function public.take_link_check(p_limit int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  this_month date := date_trunc('month', now() at time zone 'UTC')::date;
  taken boolean;
begin
  insert into public.link_check_usage (month) values (this_month) on conflict do nothing;
  update public.link_check_usage set calls = calls + 1
  where month = this_month and calls < greatest(coalesce(p_limit, 0), 0);
  taken := found;
  delete from public.link_check_usage where month < this_month - interval '1 year';
  return taken;
end;
$$;
revoke execute on function public.take_link_check(int) from public, anon, authenticated, service_role;
grant execute on function public.take_link_check(int) to service_role;

-- What the check found, until a moderator decides --------------------------------------------------

create table public.auto_flags (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id text not null check (target_id ~ '^[0-9a-f-]{1,64}$'),
  check_name text not null check (
    check_name in ('blocked_site', 'unsafe_site', 'short_link', 'new_account_link', 'repeated_link')
  ),
  url text not null check (char_length(url) <= 2048),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);
alter table public.auto_flags enable row level security;
revoke all on public.auto_flags from anon, authenticated;
create unique index auto_flags_open on public.auto_flags (target_type, target_id, check_name, url)
  where status = 'open';

-- Hold what the check found: a post or comment is hidden until a moderator looks (its writer is
-- told why, and that it was automatic), a profile goes to the queue as it is. Moderators' and
-- Quire's own content is left alone, and so is anything a moderator already looked at since it
-- last changed. True when something was hidden.
create function public.hold_for_review(p_type text, p_id text, p_check text, p_url text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
  changed_at timestamptz;
  post_ref uuid;
  site text := coalesce(substring(p_url from '^https?://([^/:?#]+)'), '');
  why text := left('Automatic check (' || p_check || '): ' || coalesce(p_url, ''), 500);
begin
  if p_type = 'post'
     and p_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.author_id, coalesce(p.edited_at, p.published_at, p.updated_at), p.id
    into author, changed_at, post_ref
    from public.posts p where p.id = p_id::uuid;
  elsif p_type = 'comment' and p_id ~ '^[1-9][0-9]{0,17}$' then
    select c.author_id, c.updated_at, c.post_id into author, changed_at, post_ref
    from public.comments c where c.id = p_id::bigint;
  elsif p_type = 'profile'
        and p_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.id into author from public.profiles p where p.id = p_id::uuid;
  else
    raise exception 'Unknown target';
  end if;
  if author is null
     or exists (select 1 from public.moderators m where m.user_id = author)
     or exists (select 1 from public.profiles p where p.id = author and p.official) then
    return false;
  end if;
  if p_type <> 'profile' and exists (
    select 1 from public.moderation_actions a
    where a.target_type = p_type and a.target_id = p_id and a.moderator_id is not null
      and a.created_at >= coalesce(changed_at, '-infinity'::timestamptz)
  ) then
    return false;
  end if;

  insert into public.auto_flags (target_type, target_id, check_name, url)
  values (p_type, p_id, p_check, left(coalesce(p_url, ''), 2048))
  on conflict do nothing;

  if p_type = 'post' then
    update public.posts set moderation = 'pending', moderation_reason = '', moderation_rule = 'spam'
    where id = p_id::uuid and moderation = 'visible';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason, rule)
      values ('auto_hide', 'post', p_id, why, 'spam');
      insert into public.notifications (recipient_id, actor_id, kind, post_id, data)
      values (author, author, 'post_pending', post_ref,
              jsonb_build_object('check', p_check, 'site', site, 'rule', 'spam', 'reason', ''));
      return true;
    end if;
  elsif p_type = 'comment' and exists (
    select 1 from public.comments c
    where c.id = p_id::bigint and c.moderation = 'visible' and c.deleted_at is null
  ) then
    perform public.take_down_comment(p_id::bigint, 'pending', null, 'auto_hide', why, 'spam');
    insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, data)
    values (author, author, 'comment_pending', post_ref, p_id::bigint,
            jsonb_build_object('check', p_check, 'site', site, 'rule', 'spam', 'reason', ''));
    return true;
  end if;
  return false;
end;
$$;
revoke execute on function public.hold_for_review(text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.hold_for_review(text, text, text, text) to service_role;

-- The queue shows what the check flagged next to what readers reported ---------------------------

drop function public.moderation_queue(int);
create function public.moderation_queue(p_limit int default 50)
returns table (
  target_type text,
  target_id text,
  reports int,
  reasons text[],
  details text[],
  flags jsonb,
  first_at timestamptz,
  last_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  with reported as (
    select r.target_type, r.target_id, count(*)::int as reports,
      array_agg(distinct r.reason) as reasons,
      (array_agg(r.details order by r.created_at desc) filter (where r.details <> ''))[1:5] as details,
      min(r.created_at) as first_at, max(r.created_at) as last_at
    from public.reports r
    where r.status = 'open'
    group by r.target_type, r.target_id
  ),
  flagged as (
    select f.target_type, f.target_id,
      jsonb_agg(jsonb_build_object('check', f.check_name, 'url', f.url) order by f.created_at) as flags,
      min(f.created_at) as first_at, max(f.created_at) as last_at
    from public.auto_flags f
    where f.status = 'open'
    group by f.target_type, f.target_id
  )
  select coalesce(r.target_type, f.target_type), coalesce(r.target_id, f.target_id),
    coalesce(r.reports, 0), coalesce(r.reasons, '{}'::text[]), r.details,
    coalesce(f.flags, '[]'::jsonb), least(r.first_at, f.first_at), greatest(r.last_at, f.last_at)
  from reported r
  full join flagged f on f.target_type = r.target_type and f.target_id = r.target_id
  order by coalesce(r.reports, 0) + case when f.flags is null then 0 else 1 end desc,
    greatest(r.last_at, f.last_at) desc
  limit least(greatest(p_limit, 1), 200);
end;
$$;
revoke execute on function public.moderation_queue(int) from public, anon, authenticated, service_role;
grant execute on function public.moderation_queue(int) to authenticated, service_role;

-- A moderator's decision answers the automatic check's flags too.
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
  update public.auto_flags set status = 'closed'
  where target_type = p_type and target_id = p_id and status = 'open';
end;
$$;
