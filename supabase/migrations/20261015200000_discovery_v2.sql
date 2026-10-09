-- Discovery: For you, a fairer Trending, smarter Who to follow and Read next, topic feeds.
--
-- Shared ideas:
-- * Engagement counts people, not actions: distinct readers who reacted, commented or reposted,
--   never the author's own. Views count logarithmically so they can't drown out the rest.
-- * Freshness decays with age in hours.
-- * One author can't fill a list: each further post of theirs counts for less.
-- * People you blocked, and people who blocked you, don't appear. Moderated posts and suspended
--   authors are already left out by listed_posts.

-- Your own reading history, so For you can lower what you've read (signed-in views are keyed
-- 'u:<user id>').
create policy "readers see their own views" on public.post_view_events for select
  using (viewer = 'u:' || (select auth.uid())::text);

create function public.blocked_either_way(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_viewer is not null and exists (
    select 1 from public.blocks
    where (blocker_id = p_viewer and blocked_id = p_author)
       or (blocker_id = p_author and blocked_id = p_viewer)
  );
$$;

-- Distinct people (other than the author) who engaged with a post.
create function public.post_engagement(p_post uuid, p_author uuid)
returns table (reactors int, commenters int, reposters int)
language sql stable security invoker as $$
  select
    (select count(distinct r.user_id)::int from public.reactions r
      where r.post_id = p_post and r.user_id <> p_author),
    (select count(distinct c.author_id)::int from public.comments c
      where c.post_id = p_post and c.author_id <> p_author
        and c.deleted_at is null and c.moderation = 'visible'),
    (select count(*)::int from public.reposts rp where rp.post_id = p_post);
$$;

-- Trending ----------------------------------------------------------------------------

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as (
  select l.*,
    (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
      / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and not public.blocked_either_way((select auth.uid()), l.author_id)
)
select s.*,
  s.raw * power(0.5, row_number() over (partition by s.author_id order by s.raw desc) - 1) as score
from scored s;

grant select on public.trending_posts to anon, authenticated;

-- For you ---------------------------------------------------------------------------------

-- Ranked for the signed-in reader: closeness (blogs and topics they follow, people they follow
-- who engaged) times quality times freshness, lowered for posts they've read. With nothing
-- followed yet it falls back to quality and freshness alone. Each row says why it's there.
create function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (post_id uuid, reason text, reason_topic text, reason_user uuid, score float8)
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
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_either_way((select id from me), l.author_id)
    order by l.live_at desc
    limit 1000
  ),
  signals as (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.one as friend,
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count, (array_agg(x.who))[1] as one
      from (
        select r.user_id as who from public.reactions r where r.post_id = c.id
        union
        select cm.author_id from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
        union
        select rp.user_id from public.reposts rp where rp.post_id = c.id
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
    ) friends
  ),
  scored as (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(extract(epoch from (now() - s.live_at)) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, row_number() over (partition by r.author_id order by r.raw desc) - 1) as final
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
    r.final
  from ranked r
  order by r.final desc, r.id
  offset least(greatest(p_offset, 0), 500)
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.for_you_feed(int, int) from public, anon;
grant execute on function public.for_you_feed(int, int) to authenticated;

-- Who to follow -------------------------------------------------------------------------

-- Blogs followed by people you follow, blogs writing in your topics, then popular ones; only
-- active blogs with a chosen handle, never ones you follow, blocked or suspended.
create function public.suggested_blogs(p_limit int default 5)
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
  candidates as (
    select p.id from public.profiles p
    where p.id is distinct from (select id from me)
      and p.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not public.blocked_either_way((select id from me), p.id)
      and exists (select 1 from public.listed_posts l where l.author_id = p.id)
  ),
  scored as (
    select c.id,
      (select count(*) from public.follows f
        where f.followee_id = c.id and f.follower_id in (select id from followed))::int as mutual,
      (select count(*) from public.post_topics pt
        join public.listed_posts l on l.id = pt.post_id
        where l.author_id = c.id and l.live_at > now() - interval '90 days'
          and pt.topic in (select topic from my_topics))::int as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

grant execute on function public.suggested_blogs(int) to anon, authenticated;

-- Read next -------------------------------------------------------------------------------

-- Posts sharing the most topics with this one, and the author's other posts, nudged by
-- quality; fresher posts edge ahead gently.
create function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select l.author_id from public.listed_posts l where l.id = p_post
    union all
    -- Hidden posts aren't listed, but readers with the link still get suggestions.
    select p.author_id from public.posts p where p.id = p_post and public.post_is_open(p)
    limit 1
  ),
  source_topics as (
    select pt.topic from public.post_topics pt where pt.post_id = p_post
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic in (select topic from source_topics))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id <> p_post
      and l.live_at > now() - interval '365 days'
      and not public.blocked_either_way((select auth.uid()), l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(extract(epoch from (now() - c.live_at)) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

grant execute on function public.related_posts(uuid, int) to anon, authenticated;

-- Topic feeds -----------------------------------------------------------------------------

-- 'top': engagement and freshness over 90 days (topics are quieter than the whole site);
-- 'latest': newest first.
create function public.topic_posts(
  p_topic text,
  p_sort text default 'top',
  p_offset int default 0,
  p_limit int default 20
) returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with candidates as (
    select l.* from public.listed_posts l
    join public.post_topics pt on pt.post_id = l.id and pt.topic = p_topic
    where not public.blocked_either_way((select auth.uid()), l.author_id)
      and (p_sort = 'latest' or l.live_at > now() - interval '90 days')
  ),
  scored as (
    select c.id, c.author_id, c.live_at,
      (1 + ln(1 + c.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(extract(epoch from (now() - c.live_at)) / 3600 + 2, 1.3) as raw
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
  )
  select s.id,
    case
      when p_sort = 'latest' then extract(epoch from s.live_at)::float8
      else s.raw * power(0.6, row_number() over (partition by s.author_id order by s.raw desc) - 1)
    end
  from scored s
  order by 2 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.topic_posts(text, text, int, int) to anon, authenticated;
