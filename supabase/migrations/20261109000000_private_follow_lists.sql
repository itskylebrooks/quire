-- Follow lists can be private: "Show who follows me and whom I follow" (Settings → Privacy, on by
-- default). Off, other people still see how many, but not who. It hides the person's own two
-- lists; someone who follows them and keeps their lists open still shows that follow on theirs
-- (their list, their choice). Friends lists were always the owner's alone.
alter table public.profiles add column show_follows boolean not null default true;
grant update (show_follows) on public.profiles to authenticated;

-- Whether this person's follow lists are open to others.
create function public.follows_visible(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select show_follows from public.profiles where id = p_profile), true);
$$;
revoke execute on function public.follows_visible(uuid) from public;
grant execute on function public.follows_visible(uuid) to anon, authenticated;

-- Reading follows directly: your own (either side), or a follow between two people whose lists
-- are both open. Everything else goes through the functions below.
drop policy "follows are public" on public.follows;
create policy "follows people chose to show" on public.follows for select using (
  follower_id = (select auth.uid())
  or followee_id = (select auth.uid())
  or (public.follows_visible(follower_id) and public.follows_visible(followee_id))
);

-- The counts stay public whatever the lists show.
create function public.follow_counts(p_profile uuid)
returns table (followers bigint, following bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.follows where followee_id = p_profile),
    (select count(*) from public.follows where follower_id = p_profile);
$$;
revoke execute on function public.follow_counts(uuid) from public;
grant execute on function public.follow_counts(uuid) to anon, authenticated;

create or replace view public.profile_stats with (security_invoker = true) as
select
  p.id,
  c.followers,
  c.following,
  (select count(*) from public.listed_posts x where x.author_id = p.id) as posts
from public.profiles p
cross join lateral public.follow_counts(p.id) c;

-- The lists dialog: nothing for others when the lists are private, and for each person whether
-- they follow the viewer ("Follows you").
drop function public.follow_list(uuid, text, text, int, int);
create function public.follow_list(
  p_profile uuid,
  p_list text,
  p_query text default null,
  p_offset int default 0,
  p_limit int default 20
)
returns table (profile_id uuid, followed_at timestamptz, friend boolean, follows_you boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as id),
  listed as (
    select case when p_list = 'followers' then f.follower_id else f.followee_id end as other,
      f.created_at
    from public.follows f
    where ((p_list = 'followers' and f.followee_id = p_profile)
        or (p_list = 'following' and f.follower_id = p_profile))
      and (coalesce((select id from me) = p_profile, false) or public.follows_visible(p_profile))
  ),
  marked as (
    select l.other, l.created_at,
      coalesce((select id from me) = p_profile, false)
        and exists (select 1 from public.friends fr
                    where fr.owner_id = p_profile and fr.friend_id = l.other) as friend,
      case
        when coalesce((select id from me) = p_profile, false) then exists (
          select 1 from public.follows m
          where (p_list = 'followers' and m.follower_id = p_profile and m.followee_id = l.other)
             or (p_list = 'following' and m.follower_id = l.other and m.followee_id = p_profile))
        else exists (
          select 1 from public.follows m
          where m.follower_id = (select id from me) and m.followee_id = l.other)
      end as close,
      exists (select 1 from public.follows y
              where y.follower_id = l.other and y.followee_id = (select id from me)) as follows_you
    from listed l
    join public.profiles p on p.id = l.other
    where p_query is null
       or p.handle ilike p_query
       or coalesce(p.display_name, '') ilike p_query
  )
  select other, created_at, friend, follows_you
  from marked
  order by friend desc, close desc, created_at desc, other desc
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.follow_list(uuid, text, text, int, int) from public;
grant execute on function public.follow_list(uuid, text, text, int, int) to anon, authenticated;
