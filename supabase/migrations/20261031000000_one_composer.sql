-- One composer. A post's photos are a gallery block at its start; a post with one is a photo
-- post (shown as a carousel), anything else a text post. The format follows the content, so it
-- can't disagree with it. Short text posts (no headings, images or embeds; about a minute to
-- read) are shown whole in feeds.

create function public.set_post_format() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.format := case
    when jsonb_path_exists(new.content, 'strict $.content[*] ? (@.type == "gallery")') then 'photo'
    else 'text'
  end;
  return new;
end;
$$;
create trigger posts_format before insert or update of content on public.posts
  for each row execute function public.set_post_format();

-- A photo post goes out with a title, at least one photo and some words. (Posts from before the
-- gallery block aren't checked; there are none outside local test data.)
alter table public.posts drop constraint photo_posts_have_a_title_and_photos;
alter table public.posts add constraint photo_posts_are_complete check (
  format = 'text'
  or status = 'draft'
  or (btrim(title) <> ''
      and jsonb_path_exists(content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]')
      and jsonb_path_exists(content, 'strict $.** ? (@.type == "text" && @.text like_regex "\\S")'))
) not valid;

-- Cards: the photos of a photo post, and the whole of a short text post.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, audience text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format, p.audience,
    coalesce(jsonb_array_length(jsonb_path_query_first(p.content,
      'strict $.content[*] ? (@.type == "gallery").attrs.photos')), 0)::int,
    jsonb_path_query_first(p.content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]'),
    case
      when p.format = 'photo' then p.content
      when p.word_count <= 150
        and not jsonb_path_exists(p.content,
          'strict $.content[*] ? (@.type == "heading" || @.type == "image" || @.type == "embed" || @.type == "tableOfContents")')
        then p.content
    end
  from public.posts p
  where p.id = any(p_ids[1:100]) and public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;
