-- Days are the reader's. Same-day notifications ("Anna and 3 others reacted…") and the Stats
-- periods and chart now start at midnight where the reader is, not in UTC; the app passes its
-- time zone (from the browser, see src/i18n/time-zone.ts). Views keep their UTC day: each is
-- stored as a day, not a moment, so a view near midnight may count on the day next to it.

-- A time zone Postgres knows, or UTC.
create function public.safe_time_zone(p_zone text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_zone is null or length(p_zone) > 64 then
    return 'UTC';
  end if;
  perform timestamptz '2000-01-01 00:00+00' at time zone p_zone;
  return p_zone;
exception when others then
  return 'UTC';
end;
$$;
revoke execute on function public.safe_time_zone(text) from public, anon;
grant execute on function public.safe_time_zone(text) to authenticated;

drop function public.notification_groups(text, int);
create function public.notification_groups(p_tab text, p_limit int, p_time_zone text default 'UTC')
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- A follow from someone you follow (a follow-back) stays on its own: it may come with
      -- "Send a friend request?".
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        and not (n.kind = 'follow' and exists (
          select 1 from public.follows f
          where f.follower_id = n.recipient_id and f.followee_id = n.actor_id))
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone public.safe_time_zone(p_time_zone), 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind in ('follow', 'friend_request', 'friend_accepted')
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;
revoke execute on function public.notification_groups(text, int, text) from public, anon;
grant execute on function public.notification_groups(text, int, text) to authenticated;

drop function public.writer_stats(int);
create function public.writer_stats(p_days int default 30, p_time_zone text default 'UTC')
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
    'subscribers', (select count(*) from public.email_subscribers where author_id = me and confirmed_at is not null),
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
revoke execute on function public.writer_stats(int, text) from public, anon;
grant execute on function public.writer_stats(int, text) to authenticated;
