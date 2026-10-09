-- Photo posts: the same posts, with photos as the content and words under them. Comments,
-- reactions, topics, feeds, email, RSS and export work as for any post.

alter table public.posts
  add column format text not null default 'text' check (format in ('text', 'photo'));
-- Chosen when the post is started ("New photo post"), never changed afterwards.
grant insert (format) on public.posts to authenticated;

-- A photo post goes out only with a title and at least one photo. (Text posts need a title too;
-- the app checks that.)
alter table public.posts add constraint photo_posts_have_a_title_and_photos check (
  format = 'text'
  or status = 'draft'
  or (btrim(title) <> '' and jsonb_path_exists(content, 'strict $.** ? (@.type == "image")'))
);

-- What a card needs to show a post's photos: its format, how many photos, and the first one's
-- attributes (address, size, smaller copies, alt text). For posts the caller can read.
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, photo_count int, cover jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs')
  from public.posts p
  where p.id = any(p_ids[1:100])
    and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;
