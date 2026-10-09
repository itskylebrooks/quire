-- Read later, oldest first too: the home page's side column lists the posts that have waited
-- longest (up to five), the Read later page the newest saves first, as before.
drop function public.saved_posts_page(int, int);
create function public.saved_posts_page(p_offset int, p_limit int, p_oldest boolean default false)
returns table (
  id uuid, slug text, title text, excerpt text, preview_image_url text,
  preview_description text, status text, pinned boolean, pin_color text,
  published_at timestamptz, scheduled_at timestamptz, view_count int, author_id uuid,
  word_count int, edited_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.title, p.excerpt, p.preview_image_url, p.preview_description, p.status,
    p.pinned, p.pin_color, p.published_at, p.scheduled_at, p.view_count, p.author_id,
    p.word_count, p.edited_at
  from public.saved_posts s
  join public.posts p on p.id = s.post_id
  where s.user_id = (select auth.uid())
    and public.post_is_live(p) and public.can_view_post(p, (select auth.uid()))
  order by case when p_oldest then s.created_at end asc,
    case when not p_oldest then s.created_at end desc, p.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 51);
$$;
revoke execute on function public.saved_posts_page(int, int, boolean) from public, anon;
grant execute on function public.saved_posts_page(int, int, boolean) to authenticated;
