-- A photo post's words are optional: it goes out with a title and at least one photo, and the
-- writer decides whether anything goes under them. The sentence rule (posts_say_enough, about 30
-- characters) and the "some words" part of photo_posts_are_complete both go; the title and the
-- photos stay required.

drop trigger posts_say_enough on public.posts;
drop function public.posts_say_enough();

alter table public.posts drop constraint photo_posts_are_complete;
alter table public.posts add constraint photo_posts_are_complete check (
  format = 'text'
  or status = 'draft'
  or (btrim(title) <> ''
      and jsonb_path_exists(content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]'))
) not valid;
