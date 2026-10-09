-- Search hides blocks in both directions, like every other list (it only hid people you blocked).
create or replace function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
    and not public.blocked_with_me(l.author_id)
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;
