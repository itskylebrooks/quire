-- Replies to people who blocked you, a reading list, and notifications grouped for the inbox.

-- Replies ------------------------------------------------------------------------------

-- Blocking already keeps someone off your posts. Under someone else's post they could still
-- answer your comments directly; now they can't. (They are not told why, as elsewhere.)
create function public.reply_accepts(p_parent bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_parent is null or not exists (
    select 1 from public.comments c
    where c.id = p_parent and public.is_blocked(c.author_id, (select auth.uid()))
  );
$$;
revoke execute on function public.reply_accepts(bigint) from public, anon;
grant execute on function public.reply_accepts(bigint) to authenticated;

drop policy "readers comment where comments are open" on public.comments;
create policy "readers comment where comments are open" on public.comments for insert
  with check (
    (select auth.uid()) = author_id
    and public.post_accepts(post_id, 'comment')
    and public.reply_accepts(parent_id)
  );

-- Saved posts --------------------------------------------------------------------------

-- A private reading list. Nobody else sees who saved what, writers included.
create table public.saved_posts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index saved_posts_newest on public.saved_posts (user_id, created_at desc);
create index saved_posts_post on public.saved_posts (post_id);
alter table public.saved_posts enable row level security;

-- A post can be saved by anyone who can read it right now: a listed post, or a link-only one
-- opened from its own address (the same header that lets its page load).
create function public.post_can_be_saved(p_post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post
      and p.author_id <> (select auth.uid())
      and (public.post_is_listed(p)
        or (p.status = 'hidden' and public.post_is_open(p) and p.slug = public.request_post_link()))
  );
$$;
revoke execute on function public.post_can_be_saved(uuid) from public, anon;
grant execute on function public.post_can_be_saved(uuid) to authenticated;

create policy "users see what they saved" on public.saved_posts for select
  using ((select auth.uid()) = user_id);
create policy "users save what they can read" on public.saved_posts for insert
  with check ((select auth.uid()) = user_id and public.post_can_be_saved(post_id));
create policy "users unsave" on public.saved_posts for delete
  using ((select auth.uid()) = user_id);
grant select, insert, delete on public.saved_posts to authenticated;

-- The reading list, newest save first. Link-only posts can't be read through the posts table
-- away from their page, so this returns the card columns (and nothing private) for every
-- saved post that is still open. A post turned back into a draft, or removed, drops out.
create function public.saved_posts_page(p_offset int, p_limit int)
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
  where s.user_id = (select auth.uid()) and public.post_is_open(p)
  order by s.created_at desc, p.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 51);
$$;
revoke execute on function public.saved_posts_page(int, int) from public, anon;
grant execute on function public.saved_posts_page(int, int) to authenticated;

-- Grouped notifications -----------------------------------------------------------------

-- Reactions, comment likes, reposts and follows on the same thing, on the same day (UTC), make
-- one entry: "Anna, Ben and 3 others liked …". Everything else stays one entry per event.
-- Runs with the reader's rights, so row-level security keeps it to their own visible rows.
create function public.notification_groups(p_tab text, p_limit int)
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind = 'follow'
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;
revoke execute on function public.notification_groups(text, int) from public, anon;
grant execute on function public.notification_groups(text, int) to authenticated;
