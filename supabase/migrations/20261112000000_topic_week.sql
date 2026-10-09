-- Beside the home feed each topic says how lively it is: its listed posts that went live in the
-- last seven days.
create or replace view public.topic_stats as
select t.slug, t.name, t.position,
  (select count(*) from public.topic_follows f where f.topic = t.slug)::int as followers,
  (select count(*) from public.post_topics pt
     join public.posts p on p.id = pt.post_id
     where pt.topic = t.slug and public.post_is_listed(p))::int as posts,
  (select count(*) from public.post_topics pt
     join public.listed_posts l on l.id = pt.post_id
     where pt.topic = t.slug and l.live_at > now() - interval '7 days')::int as posts_this_week
from public.topics t;
