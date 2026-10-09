-- Photo posts as a carousel you read in the feed, with one description for all the photos. Cards
-- get every photo and the description, not just the first.

-- For photo posts, `content` too: it's small (the photos' attributes and one description), and
-- the card shows all of it.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs'),
    case when p.format = 'photo' then p.content end
  from public.posts p
  where p.id = any(p_ids[1:100])
    and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;
