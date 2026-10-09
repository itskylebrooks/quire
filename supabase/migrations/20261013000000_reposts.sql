-- Reposts: share someone's post with your followers, optionally with a few words of your own.

create table public.reposts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, post_id)
);

create index reposts_by_user on public.reposts (user_id, created_at desc, id desc);
create index reposts_by_post on public.reposts (post_id);

alter table public.reposts enable row level security;

-- Visible while the post itself is listed; a post that goes hidden or back to draft takes its
-- reposts out of sight with it.
create policy "reposts of listed posts are public" on public.reposts for select
  using (exists (select 1 from public.posts p where p.id = post_id and public.post_is_listed(p)));

-- Only listed posts, never your own, and never from someone who blocked you.
create policy "users repost as themselves" on public.reposts for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.posts p
      where p.id = post_id
        and public.post_is_listed(p)
        and p.author_id <> (select auth.uid())
        and not public.is_blocked(p.author_id, (select auth.uid()))
    )
  );

create policy "users undo their reposts" on public.reposts for delete
  using ((select auth.uid()) = user_id);

-- The date is the server's (it orders feeds), and a repost is undone rather than edited.
revoke insert, update on public.reposts from anon, authenticated;
grant insert (user_id, post_id, comment) on public.reposts to authenticated;

create view public.repost_counts with (security_invoker = true) as
select post_id, count(*)::int as reposts from public.reposts group by post_id;

-- Tell the author; take it back if the repost is undone.
create function public.notify_repost() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
begin
  if tg_op = 'INSERT' then
    select author_id into author from public.posts where id = new.post_id;
    perform public.notify(author, new.user_id, 'repost', new.post_id);
    return new;
  end if;
  select author_id into author from public.posts where id = old.post_id;
  perform public.unnotify(author, old.user_id, 'repost', old.post_id);
  return old;
end;
$$;

create trigger reposts_notify after insert or delete on public.reposts
  for each row execute function public.notify_repost();

-- Blocking also removes the blocked person's reposts of your posts.
create or replace function public.end_follows_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  delete from public.notifications
  where recipient_id = new.blocker_id and actor_id = new.blocked_id;
  delete from public.reposts r
  using public.posts p
  where r.post_id = p.id and p.author_id = new.blocker_id and r.user_id = new.blocked_id;
  return new;
end;
$$;

-- The following feed: posts by blogs you follow, and their reposts (of posts that aren't yours
-- and whose authors you haven't blocked). Keyset paging on (feed_at, feed_key).
create function public.following_feed(
  p_before_at timestamptz default null,
  p_before_key text default null,
  p_limit int default 20
) returns table (
  feed_at timestamptz,
  feed_key text,
  post_id uuid,
  reposter_id uuid,
  repost_comment text
)
language sql stable security invoker as $$
  select * from (
    select l.live_at, 'p' || l.id::text, l.id, null::uuid, null::text
    from public.listed_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = (select auth.uid())
    union all
    select r.created_at, 'r' || lpad(r.id::text, 19, '0'), r.post_id, r.user_id, r.comment
    from public.reposts r
    join public.follows f on f.followee_id = r.user_id and f.follower_id = (select auth.uid())
    join public.listed_posts l on l.id = r.post_id
    where l.author_id <> (select auth.uid())
      and not exists (
        select 1 from public.blocks b
        where b.blocker_id = (select auth.uid()) and b.blocked_id = l.author_id
      )
  ) as items (feed_at, feed_key, post_id, reposter_id, repost_comment)
  where p_before_at is null or (items.feed_at, items.feed_key) < (p_before_at, p_before_key)
  order by items.feed_at desc, items.feed_key desc
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.following_feed(timestamptz, text, int) to authenticated;

-- /@handle/reposts is a blog page.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following', 'rss', 'reposts'));
