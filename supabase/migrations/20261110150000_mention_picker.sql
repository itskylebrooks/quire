-- Mentions you can see and choose (docs/decisions.md, 2026-11).
--
-- Writing @ in a comment now opens a list of people to pick from, and each person decides whose
-- mentions reach them. Neither may say who anyone's friends are: the list ranks the writer's own
-- friends first (only the writer sees it), and the setting decides only whether a mention
-- notifies, never how it shows in the comment.

-- Who can mention me ----------------------------------------------------------------------------

-- Everyone, the people I follow (friends always are), or nobody. A mention from anyone else still
-- shows in the comment as a link to the page; it just doesn't reach the bell, email or push.
alter table public.account_settings add column mentions_from text not null default 'following'
  check (mentions_from in ('everyone', 'following', 'nobody'));
grant update (mentions_from) on public.account_settings to authenticated;

create function public.hears_mentions_from(p_recipient uuid, p_actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case coalesce(
      (select s.mentions_from from public.account_settings s where s.user_id = p_recipient),
      'following')
    when 'everyone' then true
    when 'following' then exists (
      select 1 from public.follows f where f.follower_id = p_recipient and f.followee_id = p_actor)
    else false
  end;
$$;
revoke execute on function public.hears_mentions_from(uuid, uuid) from public, anon, authenticated;

-- As before (20261011130000_handles_for_good.sql), and a mention notifies only someone who hears
-- mentions from the writer.
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_author uuid;
  parent_author uuid;
  mentioned uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    perform public.notify(parent_author, new.author_id, 'reply', new.post_id, new.id);
  end if;
  if post_author is distinct from parent_author then
    perform public.notify(post_author, new.author_id, 'comment', new.post_id, new.id);
  end if;

  for mentioned in
    select cm.profile_id from public.comment_mentions cm
    where cm.comment_id = new.id and cm.profile_id is not null
  loop
    if mentioned is distinct from post_author and mentioned is distinct from parent_author
      and public.hears_mentions_from(mentioned, new.author_id) then
      perform public.notify(mentioned, new.author_id, 'mention', new.post_id, new.id);
    end if;
  end loop;
  return new;
end;
$$;

-- The list under @ -------------------------------------------------------------------------------

-- People to mention while writing a comment on a post, best first: the writer's friends, then the
-- people they follow, then the post's author and the people commenting on it, then anyone else
-- whose handle or name starts with what's typed (nothing until something is). A handle typed out
-- in full comes first, so the comment box can tell it's a real one.
--
-- Security invoker: it reads only what the writer could read anyway (their own friends and
-- follows, a post and its comments only if they can see it). On a Friends post it doesn't leave
-- out people who can't see the post: that would tell the writer who the author's friends are.
-- Those people simply aren't notified (notify()).
create function public.mention_suggestions(
  p_query text, p_post uuid default null, p_limit int default 6
)
returns table (profile_id uuid, handle text, display_name text, avatar_url text, friend boolean)
language sql stable security invoker set search_path = '' as $$
  with me as (
    select (select auth.uid()) as id
  ),
  typed as (
    select left(lower(ltrim(coalesce(p_query, ''), '@')), 32) as q
  ),
  ranked as (
    select f.friend_id as id, 0 as rank from public.friends f
    where f.owner_id = (select id from me)
    union all
    select f.followee_id, 1 from public.follows f where f.follower_id = (select id from me)
    union all
    select p.author_id, 2 from public.posts p where p.id = p_post
    union all
    select c.author_id, 2 from public.comments c
    where c.post_id = p_post and c.author_id is not null
    union all
    select p.id, 3 from public.profiles p, typed t
    where t.q <> '' and starts_with(lower(p.handle::text), t.q)
    union all
    select p.id, 3 from public.profiles p, typed t
    where t.q <> '' and position(' ' || t.q in ' ' || lower(p.display_name)) > 0
  ),
  best as (
    select r.id, min(r.rank) as rank from ranked r group by r.id
  )
  select p.id, p.handle::text, p.display_name, p.avatar_url, b.rank = 0
  from best b
  join public.profiles p on p.id = b.id
  cross join typed t
  where p.id is distinct from (select id from me)
    and (t.q = ''
      or starts_with(lower(p.handle::text), t.q)
      or position(' ' || t.q in ' ' || lower(p.display_name)) > 0)
    and not public.is_placeholder_handle(p.handle::text)
    -- Everyone follows Quire's own account: it's there when typed, not offered unasked.
    and not (p.official and t.q = '')
    and not public.blocked_with_me(p.id)
    and not public.is_suspended(p.id)
  order by lower(p.handle::text) = t.q desc, b.rank, starts_with(lower(p.handle::text), t.q) desc,
    lower(p.handle::text)
  limit least(greatest(p_limit, 1), 10);
$$;
revoke execute on function public.mention_suggestions(text, uuid, int) from public, anon;
grant execute on function public.mention_suggestions(text, uuid, int) to authenticated;
