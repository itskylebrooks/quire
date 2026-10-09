-- A post's type is chosen when it's started (New post, or New photo post) and never changes. It
-- used to follow the content, so adding a photo could quietly turn an essay into a carousel.
drop trigger posts_format on public.posts;
drop function public.set_post_format();

-- The content fits the type: a photo post's photos are its gallery, an essay's are in its text.
alter table public.posts add constraint posts_content_fits_format check (
  case format
    when 'text' then not jsonb_path_exists(content, 'strict $.content[*] ? (@.type == "gallery")')
    else not jsonb_path_exists(content, 'strict $.** ? (@.type == "image")')
  end
);
