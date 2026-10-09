-- A hidden post's address is its key. Until now, rows belonging to hidden posts (comments,
-- reactions, likes, topics, sections) were readable by anyone who queried those tables, which
-- also gave away which hidden posts exist. Now they're readable only by the post's author,
-- moderators (once it's out), people reading their own rows, or a request that carries the
-- post's address. The app sends that address (header x-quire-post-link) only on the page of a
-- post opened by its link, so having the link is what grants access, as it should.

-- The address the request claims to have opened, from PostgREST's request headers.
create function public.request_post_link() returns text
language sql stable set search_path = '' as $$
  select nullif(left(
    coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-quire-post-link',
    80), '');
$$;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.post_is_listed(p)
           or p.author_id = (select auth.uid())
           or (public.is_moderator() and p.status <> 'draft' and p.published_at <= now())
           or (p.status = 'hidden' and public.post_is_open(p) and p.slug = public.request_post_link()))
  );
$$;

-- Your own comments, reactions and likes are always yours to see.
drop policy "comments follow post visibility" on public.comments;
create policy "comments follow post visibility" on public.comments for select
  using (public.post_visible(post_id) or (select auth.uid()) = author_id);

drop policy "reactions follow post visibility" on public.reactions;
create policy "reactions follow post visibility" on public.reactions for select
  using (public.post_visible(post_id) or (select auth.uid()) = user_id);

drop policy "comment likes are public" on public.comment_likes;
create policy "comment likes follow their comments" on public.comment_likes for select
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.comments c where c.id = comment_id)
  );

-- Read next and the like describe a post only to those who may read it.
create or replace function public.open_post_source(p_post uuid)
returns table (author_id uuid, topics text[])
language sql stable security definer set search_path = '' as $$
  select p.author_id,
    coalesce((select array_agg(pt.topic) from public.post_topics pt where pt.post_id = p.id), '{}')
  from public.posts p
  where p.id = p_post and public.post_visible(p.id);
$$;
