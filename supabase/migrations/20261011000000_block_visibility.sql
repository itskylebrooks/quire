-- What blocking hides from the blocker: the blocked person's posts in trending and search, and
-- the notifications they already caused. (Their comments are collapsed by the app; their blog
-- stays reachable by its address, as on any public site.)

create or replace view public.trending_posts with (security_invoker = true) as
select l.*,
  (l.view_count
    + 5 * (select count(*) from public.reactions r where r.post_id = l.id)
    + 8 * (select count(*) from public.comments c where c.post_id = l.id and c.deleted_at is null)
  ) / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as score
from public.listed_posts l
where l.live_at > now() - interval '30 days'
  and not exists (
    select 1 from public.blocks b
    where b.blocker_id = (select auth.uid()) and b.blocked_id = l.author_id
  );

create or replace function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
    and not exists (
      select 1 from public.blocks b
      where b.blocker_id = (select auth.uid()) and b.blocked_id = l.author_id
    )
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

-- Blocking ends follows both ways and clears what the blocked person already sent you.
create or replace function public.end_follows_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  delete from public.notifications
  where recipient_id = new.blocker_id and actor_id = new.blocked_id;
  return new;
end;
$$;

-- A block works both ways for follows: you cannot follow someone you blocked either.
drop policy "users follow as themselves" on public.follows;
create policy "users follow as themselves" on public.follows for insert
  with check (
    (select auth.uid()) = follower_id
    and not public.is_blocked(followee_id, (select auth.uid()))
    and not public.is_blocked((select auth.uid()), followee_id)
  );
