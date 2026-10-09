-- Photos in Friends posts are private. Post photos have a Quire address, /media/<writer>/<file>,
-- that never changes. While their post is public the file lives in the public `images` bucket
-- and the address redirects there; when the post is for friends the app moves the file to this
-- private bucket, and the address serves it only to someone who may see a post that holds it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-images', 'post-images', false, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
-- No client policies: only the app (with the service role) reads and writes it.

-- Whether the asker may see a photo of this writer's: some post of theirs holding it is visible
-- to them (the writer: any of their posts, drafts and pending edits included).
create function public.media_visible(p_owner uuid, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'
    and split_part(p_path, '/', 1) = p_owner::text
    and (
      p_owner = (select auth.uid())
      or exists (
        select 1 from public.posts p
        where p.author_id = p_owner
          and public.post_is_live(p)
          and public.can_view_post(p, (select auth.uid()))
          and (strpos(p.content::text, '/media/' || p_path) > 0
               or p.preview_image_url like '%/media/' || p_path
               or p.social_image_url like '%/media/' || p_path)
      )
    );
$$;
revoke execute on function public.media_visible(uuid, text) from public;
grant execute on function public.media_visible(uuid, text) to anon, authenticated;
