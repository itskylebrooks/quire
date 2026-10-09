-- A blog's followers or following, as the lists dialog shows them: the people who matter to the
-- viewer first, then everyone else newest first, optionally narrowed by name or handle.
--   Your own lists: your friends, then mutual follows, then the rest.
--   Someone else's: people you follow, then the rest. (Their friends list stays theirs.)
-- Security definer, as anon can't read the friends table at all: friends are looked up only when
-- the viewer is the list's owner, so the function never tells anyone else who is on it. Follows
-- and profiles are public anyway.
create function public.follow_list(
  p_profile uuid,
  p_list text,
  p_query text default null,
  p_offset int default 0,
  p_limit int default 20
)
returns table (profile_id uuid, followed_at timestamptz, friend boolean)
language sql stable security definer set search_path = '' as $$
  with listed as (
    select case when p_list = 'followers' then f.follower_id else f.followee_id end as other,
      f.created_at
    from public.follows f
    where (p_list = 'followers' and f.followee_id = p_profile)
       or (p_list = 'following' and f.follower_id = p_profile)
  ),
  marked as (
    select l.other, l.created_at,
      coalesce((select auth.uid()) = p_profile, false)
        and exists (select 1 from public.friends fr
                    where fr.owner_id = p_profile and fr.friend_id = l.other) as friend,
      case
        when coalesce((select auth.uid()) = p_profile, false) then exists (
          select 1 from public.follows m
          where (p_list = 'followers' and m.follower_id = p_profile and m.followee_id = l.other)
             or (p_list = 'following' and m.follower_id = l.other and m.followee_id = p_profile))
        else exists (
          select 1 from public.follows m
          where m.follower_id = (select auth.uid()) and m.followee_id = l.other)
      end as close
    from listed l
    join public.profiles p on p.id = l.other
    where p_query is null
       or p.handle ilike p_query
       or coalesce(p.display_name, '') ilike p_query
  )
  select other, created_at, friend
  from marked
  order by friend desc, close desc, created_at desc, other desc
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.follow_list(uuid, text, text, int, int) from public;
grant execute on function public.follow_list(uuid, text, text, int, int) to anon, authenticated;

-- /@you/friends opens the dialog on your friends list, so no post can take that address.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following', 'friends', 'rss', 'reposts', 'recommended'));
