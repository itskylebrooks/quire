-- Second round of review fixes (verified against the first round's changes).


-- Publishing: at most N posts going live within a day of each other, scheduled ones included.
create or replace function public.guard_publishing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_account boolean;
  published int;
  daily int;
  goes_live timestamptz;
begin
  -- Only authors acting on their own posts (not moderators hiding them, not the system).
  if public.is_service_role() or new.status = 'draft'
     or new.author_id is distinct from (select auth.uid()) then
    return new;
  end if;
  if public.is_suspended(new.author_id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft'
     and not (new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at) then
    return new; -- Already out (or queued): an edit, not a new post.
  end if;
  goes_live := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = new.author_id;
  select count(*) into published from public.posts
  where author_id = new.author_id and id <> new.id and status <> 'draft'
    and published_at between goes_live - interval '1 day' and goes_live + interval '1 day';
  daily := 20;
  if new_account then
    daily := 3;
  end if;
  if published >= daily then
    raise exception 'Too many posts today' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  return new;
end;
$$;

-- Moderators open posts that have gone out: never drafts, never posts still queued.
create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.post_is_open(p) or p.author_id = (select auth.uid())
         or (public.is_moderator() and p.status <> 'draft' and p.published_at <= now()));
$$;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid())
           or (public.is_moderator() and p.status <> 'draft' and p.published_at <= now()))
  );
$$;

create or replace function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  -- A moderated comment's text stays in the log for moderators.
  if c.moderation = 'visible' then
    perform public.forget_comment_text(c.id);
  end if;
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

create or replace function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
  changed_at timestamptz;
begin
  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.author_id into author from public.posts p where p.id = new.target_id::uuid;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    select c.author_id into author from public.comments c where c.id = new.target_id::bigint;
  else
    return new;
  end if;
  if author is null or exists (select 1 from public.moderators m where m.user_id = author) then
    return new;
  end if;
  -- Defer to a moderator's recent call, unless the thing was edited after it.
  if new.target_type = 'post' then
    select coalesce(p.edited_at, p.published_at) into changed_at from public.posts p
    where p.id = new.target_id::uuid;
  else
    select c.updated_at into changed_at from public.comments c where c.id = new.target_id::bigint;
  end if;
  if exists (
    select 1 from public.moderation_actions a
    where a.target_type = new.target_type and a.target_id = new.target_id
      and a.moderator_id is not null and a.created_at > now() - interval '30 days'
      and a.created_at > coalesce(changed_at, '-infinity'::timestamptz)
  ) then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id)
    and not exists (
      select 1 from public.blocks b where b.blocker_id = author and b.blocked_id = r.reporter_id
    );
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif exists (
    select 1 from public.comments c
    where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
  ) then
    perform public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                     'Reported by several readers');
    perform public.notify_moderation(author, 'comment_pending',
      (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
  end if;
  return new;
end;
$$;

-- Read next: the topic pool is the last year's listed posts, best matches and newest first.
create or replace function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select * from public.open_post_source(p_post)
  ),
  pool as (
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic = any (coalesce((select topics from source), '{}'::text[])) and pt.post_id <> p_post
        and l.live_at > now() - interval '365 days'
      group by pt.post_id
      order by count(*) desc, max(l.live_at) desc
      limit 200)
    union
    (select l.id from public.listed_posts l
      where l.author_id = (select author_id from source) and l.id <> p_post
      order by l.live_at desc limit 50)
  ),
  candidates as (
    select l.id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic = any (coalesce((select topics from source), '{}'::text[])))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id in (select post_id from pool)
      and l.live_at > now() - interval '365 days'
      and not public.blocked_with_me(l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(greatest(extract(epoch from (now() - c.live_at)), 0) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

-- For you: suspended people don't vouch for posts.
create or replace function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (
  post_id uuid,
  reason text,
  reason_topic text,
  reason_user uuid,
  reason_kind text,
  score float8
)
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
  -- Candidates from each source, each bounded and index-backed, so a busy site never pushes
  -- the blogs and topics you follow out of reach.
  pool as (
    (select l.id from public.listed_posts l
      where l.author_id in (select id from followed) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select x.post_id from (
        select r.post_id, r.created_at, r.user_id as who from public.reactions r
          where r.user_id in (select id from followed)
        union all
        select c.post_id, c.created_at, c.author_id from public.comments c
          where c.author_id in (select id from followed) and c.deleted_at is null and c.moderation = 'visible'
        union all
        select rp.post_id, rp.created_at, rp.user_id from public.reposts rp
          where rp.user_id in (select id from followed)
      ) x
      where x.created_at > now() - interval '21 days' and not public.is_suspended(x.who)
      order by x.created_at desc limit 300)
    union
    (select l.id from public.listed_posts l
      where l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.id in (select id from pool)
      and l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  signals as materialized (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.who as friend,
      friends.kind as friend_kind,
      -- Read before today: today's reading doesn't reshuffle the feed while you page through it.
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
          and v.viewed_on < current_date
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count,
        (array_agg(x.who order by x.rank, x.at desc))[1] as who,
        (array_agg(x.kind order by x.rank, x.at desc))[1] as kind
      from (
        select r.user_id as who, 'reacted' as kind, 1 as rank, r.created_at as at
          from public.reactions r where r.post_id = c.id
        union all
        select rp.user_id, 'reposted', 2, rp.created_at from public.reposts rp where rp.post_id = c.id
        union all
        select cm.author_id, 'commented', 3, cm.created_at from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
        and not public.is_suspended(x.who)
    ) friends
  ),
  scored as materialized (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(greatest(extract(epoch from (now() - s.live_at)), 0) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, least(row_number() over (partition by r.author_id order by r.raw desc) - 1, 30)) as final
    from scored r
  )
  select r.id,
    case
      when r.by_followed then 'following'
      when r.friend_count > 0 then 'friends'
      when r.topic_hits > 0 then 'topic'
      else 'popular'
    end,
    r.hit_topic,
    r.friend,
    r.friend_kind,
    r.final
  from ranked r
  -- Past the end of the list there is nothing more (rather than the last page again).
  where p_offset <= 500
  order by r.final desc, r.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;

-- Deleting a suspended account also holds its handle until the suspension would have ended.
create table public.retired_handles (
  handle public.citext primary key,
  until timestamptz
);
alter table public.retired_handles enable row level security; -- The database's own checks only.

create or replace function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.suspensions;
  email text;
begin
  select * into s from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if found then
    select u.email into email from auth.users u where u.id = p_user;
    if email is not null then
      insert into public.suspended_signups (email_hash, until)
      values (encode(sha256(convert_to(lower(email), 'UTF8')), 'hex'), s.until)
      on conflict (email_hash) do update set until = excluded.until;
    end if;
    insert into public.retired_handles (handle, until)
    select p.handle, s.until from public.profiles p where p.id = p_user
    on conflict (handle) do update set until = excluded.until;
  end if;
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

-- Retired handles can't be taken.
create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  if public.is_placeholder_handle(new.handle) or public.is_reserved_handle(new.handle)
     or exists (select 1 from public.retired_handles r
                where r.handle = new.handle and (r.until is null or r.until > now())) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many. Leaving the
  -- placeholder doesn't count.
  if not public.is_placeholder_handle(old.handle)
     and (select count(*) from public.handle_history
          where profile_id = new.id and changed_at > now() - interval '30 days'
            and not public.is_placeholder_handle(handle)) >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

create or replace function public.handle_status(p_handle text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_handle !~ '^[a-z0-9_-]{3,32}$' then 'invalid'
    when public.is_placeholder_handle(p_handle) or public.is_reserved_handle(p_handle) then 'reserved'
    when exists (select 1 from public.retired_handles r
                 where r.handle = p_handle::public.citext and (r.until is null or r.until > now())) then 'reserved'
    when exists (
      select 1 from public.profiles
      where handle = p_handle::public.citext and id <> (select auth.uid())
    ) then 'taken'
    when exists (
      select 1 from public.handle_history h
      where h.handle = p_handle::public.citext and h.profile_id <> (select auth.uid())
        and h.changed_at > now() - public.handle_hold()
    ) then 'held'
    else 'available'
  end;
$$;

-- People always see their own reposts, so they can undo them (even while suspended).
create policy "users see their own reposts" on public.reposts for select
  using ((select auth.uid()) = user_id);
