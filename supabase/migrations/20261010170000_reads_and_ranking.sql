-- Ranking, round two. A "read" (the reader reached the end of a post, having stayed a while)
-- counts more than a view, which only means the page opened. Long posts fade more slowly than
-- notes, so an essay that gathers readers over a week isn't always beaten by whatever got three
-- reactions in its first hour. Moderators can see each post's score broken down, and take a post
-- out of the ranked feeds (Trending, Topics) quietly, which is logged like every moderation act.

-- Reads -----------------------------------------------------------------------------------------

-- A view's row gains "read": one per reader per post per day, like the view itself.
alter table public.post_view_events add column read boolean not null default false;
alter table public.posts add column read_count int not null default 0;

-- The server records a read the way it records a view (the same keyed viewer, never the author,
-- never a bot). It needs today's view first; a read without one is ignored.
create function public.record_read(p_post_id uuid, p_viewer text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.post_view_events
  set read = true
  where post_id = p_post_id and viewer = p_viewer and viewed_on = current_date and not read;
  if not found then
    return false;
  end if;
  update public.posts set read_count = read_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_read(uuid, text) from public, anon, authenticated;
grant execute on function public.record_read(uuid, text) to service_role;

-- Out of the ranked feeds -----------------------------------------------------------------------

-- A moderator's quiet switch: the post stays everywhere else (its address, the blog, Following,
-- search), only Trending and Topics leave it out. The writer isn't told.
alter table public.posts add column ranked boolean not null default true;

alter table public.moderation_actions drop constraint moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check
  check (action in (
    'hide_post', 'restore_post', 'remove_comment', 'restore_comment',
    'suspend', 'unsuspend', 'dismiss', 'auto_hide', 'unrank', 'rerank'
  ));

create function public.rank_post(p_post uuid, p_ranked boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  was boolean;
begin
  perform public.require_moderator();
  select ranked into was from public.posts where id = p_post for update;
  if not found then
    raise exception 'No such post';
  end if;
  if was = p_ranked then
    return;
  end if;
  update public.posts set ranked = p_ranked where id = p_post;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), case when p_ranked then 'rerank' else 'unrank' end, 'post',
    p_post::text, left(coalesce(p_reason, ''), 500));
end;
$$;
revoke execute on function public.rank_post(uuid, boolean, text) from public, anon;
grant execute on function public.rank_post(uuid, boolean, text) to authenticated;

-- The formula ----------------------------------------------------------------------------------

-- Interest in a post: 1, plus views and reads with diminishing returns (a read worth twice a
-- view), plus 2 per person who reacted, 4 per person who commented, 5 per person who recommended
-- it. Named acts by other people count most; a view alone says little.
create function public.post_interest(p_views int, p_reads int, p_reactors int, p_commenters int, p_reposters int)
returns float8
language sql immutable as $$
  select 1 + ln(1 + greatest(p_views, 0)) + 2 * ln(1 + greatest(p_reads, 0))
    + 2 * p_reactors + 4 * p_commenters + 5 * p_reposters;
$$;

-- How fast a post fades: a note at full speed, a ten-minute essay at half (the writing deserves
-- the time it takes to find readers). Photo posts have few words, so they fade like notes.
create function public.fade_slowness(p_word_count int) returns float8
language sql immutable as $$
  select 1 + least(greatest(p_word_count, 0) / 220.0, 10) / 10;
$$;

-- The hours a post has been out, slowed for long posts; +2 so the first hours don't explode.
create function public.ranking_age(p_live_at timestamptz, p_word_count int) returns float8
language sql stable as $$
  select greatest(extract(epoch from (now() - p_live_at)), 0) / 3600 / public.fade_slowness(p_word_count) + 2;
$$;
-- The ranked views run as whoever reads them, so everyone needs these three.
grant execute on function public.post_interest(int, int, int, int, int) to anon, authenticated;
grant execute on function public.fade_slowness(int) to anon, authenticated;
grant execute on function public.ranking_age(timestamptz, int) to anon, authenticated;

create or replace view public.listed_posts with (security_invoker = true) as
-- (New columns at the end: a view can grow, not reorder.)
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at, p.read_count, p.ranked
from public.posts p
where public.post_is_listed(p);

-- visible_posts stands in for listed_posts in blog_posts and the like, so it grows the same way.
create or replace view public.visible_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at, p.read_count, p.ranked
from public.posts p
where public.post_is_live(p);

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as materialized (
  select l.*,
    public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters)
      / power(public.ranking_age(l.live_at, l.word_count), 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and l.ranked
    and not public.blocked_with_me(l.author_id)
)
select s.*,
  s.raw * power(0.5, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)) as score
from scored s;
grant select on public.trending_posts to anon, authenticated;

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

-- The breakdown, for moderators: Trending's top (and the posts taken out of it), each score in
-- its parts, so the formula can be watched on real posts and a ring of accounts stands out.
create function public.ranking_breakdown(p_limit int default 20)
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
revoke execute on function public.ranking_breakdown(int) from public, anon;
grant execute on function public.ranking_breakdown(int) to authenticated;
