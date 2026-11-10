-- topic_stats reads as the reader, like every other view. It ran with its owner's rights so it
-- could count topic follows, which row-level security keeps to their owner. That was safe (it
-- only ever returned counts, and its posts were filtered by post_is_listed), but it was the one
-- view where a column added later would skip row-level security without anyone noticing, and
-- Supabase's Security Advisor reports it as critical, which buries real findings under an
-- expected one.
--
-- The counting moves into a security-definer function, as trending_scores did: the view stays
-- the same name and columns for the app, and only the function reads as the owner. It returns
-- counts per topic and nothing else, and counts only listed posts (live, visible, public, writer
-- not suspended), so a Friends post, a draft or a hidden post never adds to a topic.

create function public.topic_counts()
returns table (topic text, followers int, posts int, posts_this_week int)
language sql stable security definer set search_path = '' as $$
  select t.slug,
    (select count(*) from public.topic_follows f where f.topic = t.slug)::int,
    (select count(*) from public.post_topics pt
       join public.posts p on p.id = pt.post_id
       where pt.topic = t.slug and public.post_is_listed(p))::int,
    (select count(*) from public.post_topics pt
       join public.listed_posts l on l.id = pt.post_id
       where pt.topic = t.slug and l.live_at > now() - interval '7 days')::int
  from public.topics t;
$$;
revoke execute on function public.topic_counts() from public, anon, authenticated, service_role;
grant execute on function public.topic_counts() to anon, authenticated, service_role;

-- Same name, columns and order as before: the topic list and each topic's page read it.
create or replace view public.topic_stats with (security_invoker = true) as
select t.slug, t.name, t.position,
  coalesce(c.followers, 0) as followers,
  coalesce(c.posts, 0) as posts,
  coalesce(c.posts_this_week, 0) as posts_this_week
from public.topics t
left join public.topic_counts() c on c.topic = t.slug;

revoke all on table public.topic_stats from anon, authenticated, service_role;
grant select on table public.topic_stats to anon, authenticated, service_role;
