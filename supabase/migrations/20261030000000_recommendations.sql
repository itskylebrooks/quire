-- Reposts become recommendations. In Following, a post shows once, however many of the people
-- you follow recommend it ("Recommended by Kyle and Anna"), even if you follow its author too,
-- and moves up when someone recommends it. Readers can turn recommendations off (on by default).

alter table public.account_settings add column show_recommendations boolean not null default true;
grant update (show_recommendations) on public.account_settings to authenticated;

-- /@you/recommended is the recommendations page.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following', 'rss', 'reposts', 'recommended'));

drop function public.following_feed(timestamptz, text, int);
create function public.following_feed(
  p_before_at timestamptz default null, p_before_key text default null, p_limit int default 20
) returns table (
  feed_at timestamptz, feed_key text, post_id uuid,
  recommender_ids uuid[], recommender_count int, note text, note_by uuid
)
language sql stable as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  -- Posts by people you follow: public ones, and Friends ones where you're on the list.
  written as (
    select l.id, l.live_at from public.visible_posts l
    where l.author_id in (select id from followed)
  ),
  -- Public posts the people you follow recommend, unless you turned that off.
  recommended as (
    select r.post_id, r.user_id, r.comment, r.created_at
    from public.reposts r
    join public.listed_posts l on l.id = r.post_id
    where coalesce((select s.show_recommendations from public.account_settings s
                    where s.user_id = (select id from me)), true)
      and r.user_id in (select id from followed)
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  by_post as (
    select r.post_id, max(r.created_at) as recommended_at, count(*)::int as n,
      (array_agg(r.user_id order by r.created_at desc, r.user_id))[1:2] as ids,
      (array_agg(r.comment order by r.created_at desc) filter (where r.comment <> ''))[1] as note,
      (array_agg(r.user_id order by r.created_at desc) filter (where r.comment <> ''))[1] as note_by
    from recommended r
    group by r.post_id
  ),
  items as (
    select coalesce(w.id, b.post_id) as post_id,
      greatest(w.live_at, b.recommended_at) as at,
      coalesce(b.ids, '{}') as ids, coalesce(b.n, 0) as n, b.note, b.note_by
    from written w
    full join by_post b on b.post_id = w.id
  )
  select i.at, 'p' || i.post_id::text, i.post_id, i.ids, i.n, i.note, i.note_by
  from items i
  where p_before_at is null or (i.at, 'p' || i.post_id::text) < (p_before_at, p_before_key)
  order by i.at desc, 2 desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.following_feed(timestamptz, text, int) from public, anon;
grant execute on function public.following_feed(timestamptz, text, int) to authenticated;
