-- The Topics feed: one feed of posts from every topic the signed-in reader follows, ranked the
-- way a single topic's "Top" is (engagement and freshness, no one author dominating).

create function public.topics_feed(p_offset int default 0, p_limit int default 20)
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
      (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.3) as raw
    from tagged tg
    join public.listed_posts l on l.id = tg.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '90 days'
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

grant execute on function public.topics_feed(int, int) to authenticated;
