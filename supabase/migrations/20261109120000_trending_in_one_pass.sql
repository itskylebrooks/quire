-- Trending in one pass. The view counted each post's reactions, comments and recommendations
-- one post at a time, as the reader: every reaction and comment it touched ran post_visible()
-- under row-level security, and every post ran is_suspended() and blocked_with_me(), functions
-- that set search_path and so can't be inlined. On a copy with 50,000 posts (4,000 in the last
-- 30 days) and 300,000 reactions a page of Trending took 2.6 s, and every page and every digest
-- paid it again. This counts in sets instead (about 75 ms on the same copy), with the same
-- results: compared row by row with the old view, including suspended writers and readers,
-- blocks both ways, moderated, unranked, Friends and scheduled posts.
--
-- It reads as the owner, so it repeats post_is_listed's rules itself (published or scheduled and
-- due, visible, public, writer not suspended) and only ever returns posts that rule lets anyone
-- see. Keep the two in step. Readers' engagement is counted only on those public posts, where
-- row-level security shows it to everyone anyway; recommendations by suspended people are left
-- out, as their policy does.

create function public.trending_scores()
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
revoke execute on function public.trending_scores() from public, anon, authenticated, service_role;
grant execute on function public.trending_scores() to anon, authenticated, service_role;

-- Same name and columns as before: the home feed, the digests and the moderators' page read it.
drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
select * from public.trending_scores();
revoke all on table public.trending_posts from anon, authenticated, service_role;
grant select on table public.trending_posts to anon, authenticated, service_role;
