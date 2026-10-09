-- Paged lists as functions, so filters (followed blogs, sections, search) are joins in the
-- database instead of id lists in request URLs. All run with the caller's permissions, so
-- row-level security still decides what is visible. Keyset paging: pass the last row's
-- (live_at, id) to get the rows after it.

-- Posts from blogs the caller follows, newest first.
create function public.following_posts(
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  join public.follows f on f.followee_id = l.author_id and f.follower_id = (select auth.uid())
  where p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id)
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- One blog's posts, optionally in a section or matching a search (a sanitised tsquery).
create function public.blog_posts(
  p_author_id uuid,
  p_section_id uuid default null,
  p_query text default null,
  p_exclude_pinned boolean default false,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.author_id = p_author_id
    and (p_section_id is null or exists (
      select 1 from public.post_sections s where s.post_id = l.id and s.section_id = p_section_id))
    and (p_query is null or l.search_vector @@ to_tsquery('simple', p_query))
    and (not p_exclude_pinned or not l.pinned)
    and (p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id))
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- Search across Quire: best matches first (title beats excerpt beats body), then newest.
create function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.following_posts(timestamptz, uuid, int) to authenticated;
grant execute on function public.blog_posts(uuid, uuid, text, boolean, timestamptz, uuid, int) to anon, authenticated;
grant execute on function public.search_posts(text, int, int) to anon, authenticated;

-- Followers and following lists, newest first, keyed by when the follow happened.
create index follows_by_follower on public.follows (follower_id, created_at desc);
create index follows_by_followee_time on public.follows (followee_id, created_at desc);
