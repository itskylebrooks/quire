-- Quire's database as of its first release: every migration written during development, in the
-- order they were applied, squashed into one so production starts from a single baseline. Each
-- part keeps its original name and comments. Until the hosted project exists, a later change
-- joins the end of this file the same way; after that, it's a new migration dated after this
-- one (`supabase migration new`).

-- ================================================================================================
-- 20261006000000_init.sql
-- ================================================================================================

-- Quire schema: profiles (one blog per account), blog menu, posts with visibility, pending
-- edits kept private, follows, comments, reactions, views, and image storage.
--
-- Row-level security decides which rows a user sees; column grants decide which columns a
-- client may write. Server-owned values (publish dates, counters) are set by triggers.

create extension if not exists citext;

-- Shared helpers ---------------------------------------------------------------

create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Admin tooling (the seed script) runs with the service role and may set any column.
create function public.is_service_role() returns boolean
language sql stable as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role';
$$;

-- Profiles ---------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle citext not null unique check (handle ~ '^[a-z0-9_-]{3,32}$'),
  display_name text not null default '' check (char_length(display_name) <= 80),
  bio text not null default '' check (char_length(bio) <= 300),
  website text check (website ~ '^https?://'),
  avatar_url text,
  -- Blog-wide switches.
  allow_comments boolean not null default true,
  allow_reactions boolean not null default true,
  show_author boolean not null default true,
  show_sections boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "users update their own profile" on public.profiles for update
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

revoke insert, update on public.profiles from anon, authenticated;
grant update (handle, display_name, bio, website, avatar_url, allow_comments, allow_reactions,
  show_author, show_sections) on public.profiles to authenticated;

-- Every new account gets a blog with a placeholder handle it can rename later. The display
-- name starts empty (the app shows @handle) so no part of the email address is published.
create function public.create_profile_for_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, handle)
  values (new.id, 'user-' || right(replace(new.id::text, '-', ''), 16));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.create_profile_for_user();

-- Blog menu: sections and navigation links -------------------------------------

create table public.sections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{1,40}$'),
  title text not null check (char_length(title) between 1 and 60),
  position int not null default 0,
  unique (owner_id, slug)
);

create table public.menu_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  url text not null check (url ~ '^(https?://|/)'),
  position int not null default 0
);

create index sections_by_owner_position on public.sections (owner_id, position);
create index menu_links_by_owner on public.menu_links (owner_id, position);

-- At most ten sections and ten links per blog.
create function public.limit_ten_per_owner() returns trigger
language plpgsql as $$
declare
  existing int;
begin
  execute format('select count(*) from public.%I where owner_id = $1', tg_table_name)
    into existing using new.owner_id;
  if existing >= 10 then
    raise exception 'A blog can have at most 10 %', replace(tg_table_name, '_', ' ');
  end if;
  return new;
end;
$$;

create trigger sections_limit before insert on public.sections
  for each row execute function public.limit_ten_per_owner();
create trigger menu_links_limit before insert on public.menu_links
  for each row execute function public.limit_ten_per_owner();

alter table public.sections enable row level security;
alter table public.menu_links enable row level security;

create policy "sections are public" on public.sections for select using (true);
create policy "owners add sections" on public.sections for insert
  with check ((select auth.uid()) = owner_id);
create policy "owners edit sections" on public.sections for update
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owners remove sections" on public.sections for delete
  using ((select auth.uid()) = owner_id);

create policy "menu links are public" on public.menu_links for select using (true);
create policy "owners add menu links" on public.menu_links for insert
  with check ((select auth.uid()) = owner_id);
create policy "owners edit menu links" on public.menu_links for update
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "owners remove menu links" on public.menu_links for delete
  using ((select auth.uid()) = owner_id);

-- Posts ------------------------------------------------------------------------

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null check (slug ~ '^[A-Za-z0-9_-]{1,80}$'),
  -- draft: author only. published: listed. hidden: readable by exact link, never listed.
  -- scheduled: becomes published once scheduled_at has passed.
  status text not null default 'draft'
    check (status in ('draft', 'published', 'hidden', 'scheduled')),
  scheduled_at timestamptz,
  -- Set by a trigger: when the post went (or goes) live. Null for drafts.
  published_at timestamptz,

  -- What readers see. Editor documents are ProseMirror JSON. Pending edits to a live post
  -- live in post_drafts, which only the author can read.
  title text not null default '' check (char_length(title) <= 300),
  content jsonb not null default '{"type":"doc","content":[]}'::jsonb,
  excerpt text not null default '',

  -- Publish settings.
  allow_indexing boolean not null default true,
  preview_image_url text,
  preview_description text check (char_length(preview_description) <= 300),
  social_image_url text,
  social_title text check (char_length(social_title) <= 200),
  social_description text check (char_length(social_description) <= 300),
  comments_enabled boolean not null default true,
  reactions_enabled boolean not null default true,
  sharing_enabled boolean not null default true,
  show_related boolean not null default true,
  pinned boolean not null default false,
  pin_color text check (pin_color ~ '^#[0-9a-fA-F]{6}$'),

  view_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A draft nobody has typed into yet: reused for the next "New post", hidden from lists.
  is_blank boolean generated always as (
    status = 'draft' and title = '' and content = '{"type":"doc","content":[]}'::jsonb
  ) stored,

  unique (author_id, slug),
  constraint posts_scheduled_at_iff_scheduled check ((status = 'scheduled') = (scheduled_at is not null)),
  constraint posts_live_has_date check (status = 'draft' or published_at is not null),
  constraint posts_pin_only_listed check (not pinned or status in ('published', 'scheduled')),
  constraint posts_pin_color_needs_pin check (pin_color is null or pinned)
);

-- One pinned post per blog.
create unique index posts_one_pinned_per_author on public.posts (author_id) where pinned;
create index posts_by_author on public.posts (author_id, published_at desc);
create index posts_listed on public.posts (published_at desc)
  where status in ('published', 'scheduled');

-- Clients write only these columns; publish dates and counters are the database's job.
revoke insert, update on public.posts from anon, authenticated;
grant insert (author_id, slug, title, content) on public.posts to authenticated;
grant update (slug, status, scheduled_at, title, content, excerpt, allow_indexing,
  preview_image_url, preview_description, social_image_url, social_title, social_description,
  comments_enabled, reactions_enabled, sharing_enabled, show_related, pinned, pin_color)
  on public.posts to authenticated;

-- Content changes bump updated_at; view counting does not.
create trigger posts_touch before update on public.posts
  for each row when (old.view_count is not distinct from new.view_count)
  execute function public.touch_updated_at();

-- The publish date: now() when a post first goes live (kept on later updates), the chosen
-- time for scheduled posts, null for drafts. Scheduled times must be in the future.
create function public.set_published_at() returns trigger
language plpgsql as $$
begin
  if public.is_service_role() and new.published_at is not null then
    return new;
  end if;
  if new.status = 'scheduled' then
    if (tg_op = 'INSERT' or old.status <> 'scheduled' or new.scheduled_at is distinct from old.scheduled_at)
       and new.scheduled_at <= now() then
      raise exception 'A scheduled time must be in the future';
    end if;
    new.published_at := new.scheduled_at;
  elsif new.status in ('published', 'hidden') then
    new.published_at := case
      when tg_op = 'UPDATE' and old.status in ('published', 'hidden') then old.published_at
      when tg_op = 'UPDATE' and old.status = 'scheduled' and old.scheduled_at <= now() then old.published_at
      else now()
    end;
  else
    new.published_at := null;
  end if;
  return new;
end;
$$;

create trigger posts_published_at before insert or update of status, scheduled_at on public.posts
  for each row execute function public.set_published_at();

-- Pinning a post unpins the author's previous pinned post.
create function public.unpin_previous() returns trigger
language plpgsql as $$
begin
  update public.posts set pinned = false, pin_color = null
    where author_id = new.author_id and id <> new.id and pinned;
  return new;
end;
$$;

create trigger posts_unpin_previous before insert or update of pinned on public.posts
  for each row when (new.pinned) execute function public.unpin_previous();

-- Listed (in feeds, on the blog, through the table): published and due scheduled posts.
-- Hidden posts are deliberately absent so nobody can enumerate them; they are opened by exact
-- link through get_post_by_slug.
create function public.post_is_listed(p public.posts) returns boolean
language sql stable as $$
  select p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now());
$$;

-- Open to readers who have the post's id or link: listed posts plus hidden ones.
create function public.post_is_open(p public.posts) returns boolean
language sql stable as $$
  select public.post_is_listed(p) or p.status = 'hidden';
$$;

alter table public.posts enable row level security;

create policy "listed posts are public, everything else only for the author"
  on public.posts for select
  using (public.post_is_listed(posts) or (select auth.uid()) = author_id);
create policy "authors insert posts" on public.posts for insert
  with check ((select auth.uid()) = author_id);
create policy "authors update posts" on public.posts for update
  using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "authors delete posts" on public.posts for delete
  using ((select auth.uid()) = author_id);

-- A post by its link, including hidden ones, or any of the caller's own posts.
create function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;

-- For policies on comments, reactions and sections: can the caller see this post?
create function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id and (public.post_is_open(p) or p.author_id = (select auth.uid()))
  );
$$;

grant execute on function public.get_post_by_slug(uuid, text) to anon, authenticated;
grant execute on function public.post_visible(uuid) to anon, authenticated;

-- Whether readers may comment on or react to a post: it is open to them and both the post
-- and its blog allow it. Definer, so hidden posts (invisible through the table) still count.
create function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p join public.profiles b on b.id = p.author_id
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid()))
      and p.status <> 'draft'
      and case p_kind
        when 'comment' then p.comments_enabled and b.allow_comments
        when 'reaction' then p.reactions_enabled and b.allow_reactions
        else false
      end
  );
$$;

grant execute on function public.post_accepts(uuid, text) to authenticated;

-- Posts as readers see them in lists.
create view public.listed_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at
from public.posts p
where public.post_is_listed(p);

-- Pending edits to a live post, readable only by its author until they are published.
create table public.post_drafts (
  post_id uuid primary key references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 300),
  content jsonb not null,
  updated_at timestamptz not null default now()
);

create trigger post_drafts_touch before update on public.post_drafts
  for each row execute function public.touch_updated_at();

alter table public.post_drafts enable row level security;

create policy "authors read their pending edits" on public.post_drafts for select
  using ((select auth.uid()) = author_id);
create policy "authors add pending edits" on public.post_drafts for insert
  with check (
    (select auth.uid()) = author_id
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );
create policy "authors change pending edits" on public.post_drafts for update
  using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "authors discard pending edits" on public.post_drafts for delete
  using ((select auth.uid()) = author_id);

create table public.post_sections (
  post_id uuid not null references public.posts (id) on delete cascade,
  section_id uuid not null references public.sections (id) on delete cascade,
  primary key (post_id, section_id)
);

create index post_sections_by_section on public.post_sections (section_id);

alter table public.post_sections enable row level security;

create policy "post sections follow post visibility" on public.post_sections for select
  using (public.post_visible(post_id));
create policy "authors add post sections" on public.post_sections for insert
  with check (
    exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
    and exists (select 1 from public.sections s where s.id = section_id and s.owner_id = (select auth.uid()))
  );
create policy "authors remove post sections" on public.post_sections for delete
  using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

-- Slug availability within the caller's blog, for the live check in the publish panel.
create function public.slug_available(p_slug text, p_post_id uuid default null)
returns boolean
language sql stable security invoker as $$
  select not exists (
    select 1 from public.posts
    where author_id = (select auth.uid()) and slug = p_slug
      and (p_post_id is null or id <> p_post_id)
  );
$$;

-- One view per page load. Runs as definer so readers can bump the counter.
create function public.record_view(p_post_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.posts p set view_count = view_count + 1
  where p.id = p_post_id and public.post_is_open(p);
$$;

grant execute on function public.record_view(uuid) to anon, authenticated;

-- Follows ----------------------------------------------------------------------

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_by_followee on public.follows (followee_id);

alter table public.follows enable row level security;

create policy "follows are public" on public.follows for select using (true);
create policy "users follow as themselves" on public.follows for insert
  with check ((select auth.uid()) = follower_id);
create policy "users unfollow as themselves" on public.follows for delete
  using ((select auth.uid()) = follower_id);

create view public.profile_stats with (security_invoker = true) as
select
  p.id,
  (select count(*) from public.follows f where f.followee_id = p.id) as followers,
  (select count(*) from public.follows f where f.follower_id = p.id) as following,
  (select count(*) from public.listed_posts x where x.author_id = p.id) as posts
from public.profiles p;

-- Comments ---------------------------------------------------------------------

create table public.comments (
  -- Numeric ids give short, stable anchors: #c_<id>.
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  parent_id bigint references public.comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comments_by_post on public.comments (post_id, created_at);
create index comments_by_author on public.comments (author_id);
create index comments_by_parent on public.comments (parent_id) where parent_id is not null;

create trigger comments_touch before update on public.comments
  for each row execute function public.touch_updated_at();

-- Replies are one level deep and must belong to the same post.
create function public.check_comment_parent() returns trigger
language plpgsql as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.comments where id = new.parent_id;
  if not found or parent.post_id <> new.post_id then
    raise exception 'A reply must be on the same post as its parent';
  end if;
  if parent.parent_id is not null then
    -- Replying to a reply attaches to the thread's top comment.
    new.parent_id := parent.parent_id;
  end if;
  return new;
end;
$$;

create trigger comments_parent before insert on public.comments
  for each row execute function public.check_comment_parent();

create table public.comment_likes (
  comment_id bigint not null references public.comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (comment_id, user_id)
);

create index comment_likes_by_user on public.comment_likes (user_id);

alter table public.comments enable row level security;
alter table public.comment_likes enable row level security;

-- Comments can be edited, never moved: only the body is writable.
revoke update on public.comments from anon, authenticated;
grant update (body) on public.comments to authenticated;

create policy "comments follow post visibility" on public.comments for select
  using (public.post_visible(post_id));
create policy "readers comment where comments are open" on public.comments for insert
  with check (
    (select auth.uid()) = author_id and public.post_accepts(post_id, 'comment')
  );
create policy "authors edit their comments" on public.comments for update
  using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "comment authors and post authors delete comments" on public.comments for delete
  using (
    (select auth.uid()) = author_id
    or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

create policy "comment likes are public" on public.comment_likes for select using (true);
create policy "users like as themselves" on public.comment_likes for insert
  with check ((select auth.uid()) = user_id);
create policy "users unlike as themselves" on public.comment_likes for delete
  using ((select auth.uid()) = user_id);

-- Reactions --------------------------------------------------------------------

create table public.reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Emoji only (with variation selectors and joiners), so no text can pose as a reaction.
  emoji text not null check (
    char_length(emoji) between 1 and 16
    and emoji ~ '^[©®‼⁉™ℹ↔-↪⌚-⏿Ⓜ▪-➿⤴⤵⬅-⭕〰〽㊗㊙️‍⃣\U0001F000-\U0001FAFF]+$'
  ),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);

create index reactions_by_user on public.reactions (user_id);

alter table public.reactions enable row level security;

create policy "reactions follow post visibility" on public.reactions for select
  using (public.post_visible(post_id));
create policy "readers react where reactions are open" on public.reactions for insert
  with check (
    (select auth.uid()) = user_id and public.post_accepts(post_id, 'reaction')
  );
create policy "users remove their reactions" on public.reactions for delete
  using ((select auth.uid()) = user_id);

-- Per-post counters for cards and the stats line.
create view public.post_counts with (security_invoker = true) as
select
  p.id as post_id,
  (select count(*) from public.comments c where c.post_id = p.id) as comments,
  (select count(*) from public.reactions r where r.post_id = p.id) as reactions
from public.posts p;

-- Image storage ----------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

-- Users upload into a folder named after their user id.
create policy "users upload their own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "users delete their own images" on storage.objects for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ================================================================================================
-- 20261007000000_notifications.sql
-- ================================================================================================

-- Notifications: written by triggers when someone interacts with you, read by you alone.

create table public.notifications (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  -- An open set so new kinds (for example a tip received) need no schema change. Today:
  -- follow, comment, reply, reaction, comment_like. The app ignores kinds it does not know.
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  post_id uuid references public.posts (id) on delete cascade,
  comment_id bigint references public.comments (id) on delete cascade,
  emoji text check (char_length(emoji) <= 16),
  -- Extra details for future kinds, so they do not need new columns.
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (recipient_id <> actor_id)
);

create index notifications_inbox on public.notifications (recipient_id, created_at desc);
create index notifications_unread on public.notifications (recipient_id) where read_at is null;
create index notifications_actor on public.notifications (actor_id);
create index notifications_post on public.notifications (post_id) where post_id is not null;
create index notifications_comment on public.notifications (comment_id) where comment_id is not null;

alter table public.notifications enable row level security;

create policy "users read their notifications" on public.notifications for select
  using ((select auth.uid()) = recipient_id);
create policy "users mark their notifications read" on public.notifications for update
  using ((select auth.uid()) = recipient_id) with check ((select auth.uid()) = recipient_id);
create policy "users clear their notifications" on public.notifications for delete
  using ((select auth.uid()) = recipient_id);

-- Clients may only change read_at; everything else is written by the triggers below.
revoke insert, update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- One notification per distinct event: repeating an action (unfollow, follow again) replaces the
-- earlier one instead of stacking duplicates.
create function public.notify(
  p_recipient uuid,
  p_actor uuid,
  p_kind text,
  p_post uuid default null,
  p_comment bigint default null,
  p_emoji text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor then
    return;
  end if;
  delete from public.notifications
  where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind
    and post_id is not distinct from p_post
    and comment_id is not distinct from p_comment
    and emoji is not distinct from p_emoji;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, emoji)
  values (p_recipient, p_actor, p_kind, p_post, p_comment, p_emoji);
end;
$$;

-- Undo: when the follow, reaction or like is taken back, so is its notification.
create function public.unnotify(
  p_recipient uuid,
  p_actor uuid,
  p_kind text,
  p_post uuid default null,
  p_comment bigint default null,
  p_emoji text default null
) returns void
language sql security definer set search_path = '' as $$
  delete from public.notifications
  where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind
    and post_id is not distinct from p_post
    and comment_id is not distinct from p_comment
    and emoji is not distinct from p_emoji;
$$;

-- Only the triggers call these.
revoke execute on function public.notify(uuid, uuid, text, uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.unnotify(uuid, uuid, text, uuid, bigint, text) from public, anon, authenticated;

-- Follows ----------------------------------------------------------------------

create function public.notify_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify(new.followee_id, new.follower_id, 'follow');
    return new;
  end if;
  perform public.unnotify(old.followee_id, old.follower_id, 'follow');
  return old;
end;
$$;

create trigger follows_notify after insert or delete on public.follows
  for each row execute function public.notify_follow();

-- Comments: the post's author hears about new comments, a comment's author about replies. ---

create function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_author uuid;
  parent_author uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    perform public.notify(parent_author, new.author_id, 'reply', new.post_id, new.id);
  end if;
  -- The post's author also hears about replies on their post, unless they were the one replied to.
  if post_author is distinct from parent_author then
    perform public.notify(post_author, new.author_id, 'comment', new.post_id, new.id);
  end if;
  return new;
end;
$$;

create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_comment();

-- Reactions --------------------------------------------------------------------

create function public.notify_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_author uuid;
  r public.reactions;
begin
  r := coalesce(new, old);
  select author_id into post_author from public.posts where id = r.post_id;
  if tg_op = 'INSERT' then
    perform public.notify(post_author, r.user_id, 'reaction', r.post_id, null, r.emoji);
  else
    perform public.unnotify(post_author, r.user_id, 'reaction', r.post_id, null, r.emoji);
  end if;
  return r;
end;
$$;

create trigger reactions_notify after insert or delete on public.reactions
  for each row execute function public.notify_reaction();

-- Comment likes ----------------------------------------------------------------

create function public.notify_comment_like() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.comment_likes;
  c public.comments;
begin
  l := coalesce(new, old);
  select * into c from public.comments where id = l.comment_id;
  if c.id is null then
    return l; -- The comment is being deleted; its notifications cascade away.
  end if;
  if tg_op = 'INSERT' then
    perform public.notify(c.author_id, l.user_id, 'comment_like', c.post_id, c.id);
  else
    perform public.unnotify(c.author_id, l.user_id, 'comment_like', c.post_id, c.id);
  end if;
  return l;
end;
$$;

create trigger comment_likes_notify after insert or delete on public.comment_likes
  for each row execute function public.notify_comment_like();

-- ================================================================================================
-- 20261008000000_comments_and_counts.sql
-- ================================================================================================

-- Atomic section updates, counts computed in the database, and deletions that keep replies.

-- Sections ---------------------------------------------------------------------

-- Replace a post's sections in one statement, so a bad id cannot leave it with none.
create function public.set_post_sections(p_post_id uuid, p_section_ids uuid[]) returns void
language plpgsql security invoker as $$
begin
  if not exists (select 1 from public.posts where id = p_post_id and author_id = (select auth.uid())) then
    raise exception 'Not your post';
  end if;
  if exists (
    select 1 from unnest(p_section_ids) as s(id)
    where not exists (select 1 from public.sections where id = s.id and owner_id = (select auth.uid()))
  ) then
    raise exception 'Unknown section';
  end if;
  delete from public.post_sections where post_id = p_post_id;
  insert into public.post_sections (post_id, section_id)
  select p_post_id, id from unnest(p_section_ids) as s(id)
  on conflict do nothing;
end;
$$;

grant execute on function public.set_post_sections(uuid, uuid[]) to authenticated;

-- Counts -----------------------------------------------------------------------

-- Per-emoji totals, so readers never depend on fetching every reaction row.
create view public.reaction_counts with (security_invoker = true) as
select post_id, emoji, count(*)::int as count
from public.reactions
group by post_id, emoji;

create view public.comment_like_counts with (security_invoker = true) as
select comment_id, count(*)::int as likes
from public.comment_likes
group by comment_id;

-- Deleting comments ------------------------------------------------------------

-- A comment with replies is blanked instead of removed, so other people's replies stay.
alter table public.comments add column deleted_at timestamptz;
alter table public.comments drop constraint comments_body_check;
alter table public.comments add constraint comments_body_check
  check (deleted_at is not null or char_length(btrim(body)) between 1 and 5000);

-- Removed comments' text never reaches clients, even through the table.
create function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

grant execute on function public.delete_comment(bigint) to authenticated;

-- Deleted comments cannot be edited back to life, replied to or liked.
create or replace function public.check_comment_parent() returns trigger
language plpgsql as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.comments where id = new.parent_id;
  if not found or parent.post_id <> new.post_id or parent.deleted_at is not null then
    raise exception 'A reply must be on the same post as a comment that still exists';
  end if;
  if parent.parent_id is not null then
    new.parent_id := parent.parent_id;
  end if;
  return new;
end;
$$;

drop policy "authors edit their comments" on public.comments;
create policy "authors edit their comments" on public.comments for update
  using ((select auth.uid()) = author_id and deleted_at is null)
  with check ((select auth.uid()) = author_id);

drop policy "users like as themselves" on public.comment_likes;
create policy "users like as themselves" on public.comment_likes for insert
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.comments c where c.id = comment_id and c.deleted_at is null)
  );

-- ================================================================================================
-- 20261008100000_blank_drafts.sql
-- ================================================================================================

-- A draft counts as blank when it has no title and either no blocks or one empty paragraph
-- (what the editor saves after everything is deleted), so emptied drafts are reused too.
alter table public.posts drop column is_blank;
alter table public.posts add column is_blank boolean generated always as (
  status = 'draft' and title = '' and (
    jsonb_array_length(content -> 'content') = 0
    or (
      jsonb_array_length(content -> 'content') = 1
      and content -> 'content' -> 0 ->> 'type' = 'paragraph'
      and coalesce(jsonb_array_length(content -> 'content' -> 0 -> 'content'), 0) = 0
    )
  )
) stored;

-- ================================================================================================
-- 20261009000000_discovery.sql
-- ================================================================================================

-- Discovery: full-text search, trending with paging, honest view counts, mentions in comments,
-- and post addresses reserved for blog pages.

-- Search -----------------------------------------------------------------------

-- Plain text of an editor document: every text node, in order.
create function public.doc_text(doc jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg(t #>> '{}', ' '), '')
  from jsonb_path_query(doc, 'strict $.**.text') as t;
$$;

-- What readers can find: the published title, excerpt and body. Pending edits live in
-- post_drafts and are never indexed. 'simple' keeps it language-neutral (Russian included).
alter table public.posts add column search_vector tsvector;

create function public.posts_search_vector() returns trigger
language plpgsql as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('simple', coalesce(new.excerpt, '')), 'B')
    || setweight(to_tsvector('simple', left(public.doc_text(new.content), 100000)), 'C');
  return new;
end;
$$;

create trigger posts_search before insert or update of title, excerpt, content on public.posts
  for each row execute function public.posts_search_vector();

update public.posts set title = title;

create index posts_search on public.posts using gin (search_vector);

-- Lists expose the search vector so feeds, blogs and search share one view.
create or replace view public.listed_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector
from public.posts p
where public.post_is_listed(p);

-- Trending ---------------------------------------------------------------------

-- Engagement weighted by age over the last 30 days, ordered in the database so it can page.
create view public.trending_posts with (security_invoker = true) as
select l.*,
  (l.view_count
    + 5 * (select count(*) from public.reactions r where r.post_id = l.id)
    + 8 * (select count(*) from public.comments c where c.post_id = l.id and c.deleted_at is null)
  ) / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as score
from public.listed_posts l
where l.live_at > now() - interval '30 days';

-- Views ------------------------------------------------------------------------

-- One view per reader per post per day. The reader key is computed by the app server (the user
-- id, or a keyed hash of network details for signed-out readers) and never stored in clear.
create table public.post_view_events (
  post_id uuid not null references public.posts (id) on delete cascade,
  viewer text not null check (char_length(viewer) between 16 and 128),
  viewed_on date not null default current_date,
  primary key (post_id, viewer, viewed_on)
);

alter table public.post_view_events enable row level security;
-- No policies: only the service role (the app server) touches this table.

drop function public.record_view(uuid);

create function public.record_view(p_post_id uuid, p_viewer text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer)
  select p.id, p_viewer from public.posts p where p.id = p_post_id and public.post_is_open(p)
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;

-- Readers cannot call it directly any more; the app server does, with the service role.
revoke execute on function public.record_view(uuid, text) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text) to service_role;

-- Mentions ---------------------------------------------------------------------

-- @handle in a new comment notifies that person (at most five per comment), unless they already
-- hear about it as the post's author or the person replied to.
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
    select p.id
    from (
      select distinct lower(m[1]) as handle
      from regexp_matches(new.body, '(?:^|[^a-z0-9_@-])@([a-z0-9_-]{3,32})', 'gi') as m
      limit 5
    ) h
    join public.profiles p on p.handle = h.handle::public.citext
  loop
    if mentioned is distinct from post_author and mentioned is distinct from parent_author then
      perform public.notify(mentioned, new.author_id, 'mention', new.post_id, new.id);
    end if;
  end loop;
  return new;
end;
$$;

-- Reserved addresses -----------------------------------------------------------

-- /@handle/followers and /@handle/following are blog pages, so posts cannot take those slugs.
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following'));

-- ================================================================================================
-- 20261009100000_listing_functions.sql
-- ================================================================================================

-- Paged lists as functions, so filters (followed blogs, sections, search) are joins in the
-- database instead of id lists in request URLs. All run with the caller's permissions, so
-- row-level security still decides what is visible. Keyset paging: pass the last row's
-- (live_at, id) to get the rows after it.

-- Posts from blogs the caller follows, newest first.
create function public.following_posts(
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  join public.follows f on f.followee_id = l.author_id and f.follower_id = (select auth.uid())
  where p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id)
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- One blog's posts, optionally in a section or matching a search (a sanitised tsquery).
create function public.blog_posts(
  p_author_id uuid,
  p_section_id uuid default null,
  p_query text default null,
  p_exclude_pinned boolean default false,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.author_id = p_author_id
    and (p_section_id is null or exists (
      select 1 from public.post_sections s where s.post_id = l.id and s.section_id = p_section_id))
    and (p_query is null or l.search_vector @@ to_tsquery('simple', p_query))
    and (not p_exclude_pinned or not l.pinned)
    and (p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id))
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- Search across Quire: best matches first (title beats excerpt beats body), then newest.
create function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.following_posts(timestamptz, uuid, int) to authenticated;
grant execute on function public.blog_posts(uuid, uuid, text, boolean, timestamptz, uuid, int) to anon, authenticated;
grant execute on function public.search_posts(text, int, int) to anon, authenticated;

-- Followers and following lists, newest first, keyed by when the follow happened.
create index follows_by_follower on public.follows (follower_id, created_at desc);
create index follows_by_followee_time on public.follows (followee_id, created_at desc);

-- ================================================================================================
-- 20261010000000_launch_readiness.sql
-- ================================================================================================

-- Launch readiness: new-post notifications, blocking, reports, and account deletion that keeps
-- other people's replies. Also reserves the RSS address.

-- Reserved addresses -------------------------------------------------------------

alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following', 'rss'));

-- Blocking -----------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index blocks_by_blocked on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- Only the blocker sees or changes their block list; nobody learns who blocked them.
create policy "users see their blocks" on public.blocks for select
  using ((select auth.uid()) = blocker_id);
create policy "users block as themselves" on public.blocks for insert
  with check ((select auth.uid()) = blocker_id);
create policy "users unblock as themselves" on public.blocks for delete
  using ((select auth.uid()) = blocker_id);

create function public.is_blocked(p_blocker uuid, p_blocked uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where blocker_id = p_blocker and blocked_id = p_blocked);
$$;

-- Blocking ends follows in both directions.
create function public.end_follows_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  return new;
end;
$$;

create trigger blocks_end_follows after insert on public.blocks
  for each row execute function public.end_follows_on_block();

-- People you blocked cannot follow you…
drop policy "users follow as themselves" on public.follows;
create policy "users follow as themselves" on public.follows for insert
  with check (
    (select auth.uid()) = follower_id
    and not public.is_blocked(followee_id, (select auth.uid()))
  );

-- …nor comment on or react to your posts.
create or replace function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p join public.profiles b on b.id = p.author_id
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid()))
      and p.status <> 'draft'
      and not public.is_blocked(p.author_id, (select auth.uid()))
      and case p_kind
        when 'comment' then p.comments_enabled and b.allow_comments
        when 'reaction' then p.reactions_enabled and b.allow_reactions
        else false
      end
  );
$$;

-- …nor reach you through notifications.
create or replace function public.notify(
  p_recipient uuid,
  p_actor uuid,
  p_kind text,
  p_post uuid default null,
  p_comment bigint default null,
  p_emoji text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor or public.is_blocked(p_recipient, p_actor) then
    return;
  end if;
  delete from public.notifications
  where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind
    and post_id is not distinct from p_post
    and comment_id is not distinct from p_comment
    and emoji is not distinct from p_emoji;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, emoji)
  values (p_recipient, p_actor, p_kind, p_post, p_comment, p_emoji);
end;
$$;

-- New posts from blogs you follow --------------------------------------------------

-- A notification can wait for its moment (a scheduled post) and stays invisible until then.
alter table public.notifications add column visible_at timestamptz not null default now();
drop index public.notifications_inbox;
create index notifications_inbox on public.notifications (recipient_id, created_at desc);

drop policy "users read their notifications" on public.notifications;
create policy "users read their notifications" on public.notifications for select
  using ((select auth.uid()) = recipient_id and visible_at <= now());
drop policy "users mark their notifications read" on public.notifications;
create policy "users mark their notifications read" on public.notifications for update
  using ((select auth.uid()) = recipient_id and visible_at <= now())
  with check ((select auth.uid()) = recipient_id);

alter table public.profiles add column notify_new_posts boolean not null default true;
grant update (notify_new_posts) on public.profiles to authenticated;

-- When followers were told about a post (null: not yet). Set by the database only.
alter table public.posts add column announced_at timestamptz;

-- Tell followers once per post: when it is published, or (for a scheduled post) at its time.
-- Taking a scheduled post back before it goes out withdraws the announcement.
create function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
      elsif new.status in ('draft', 'hidden') then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        new.announced_at := null;
      end if;
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id);
  new.announced_at := now();
  return new;
end;
$$;

create trigger posts_announce before update of status, scheduled_at on public.posts
  for each row execute function public.announce_post();

-- Reports ----------------------------------------------------------------------

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id text not null check (target_id ~ '^[0-9a-f-]{1,64}$'),
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'impersonation', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

create index reports_open on public.reports (created_at) where status = 'open';

alter table public.reports enable row level security;

-- Reporters see and file their own reports; moderators work in the dashboard (service role).
create policy "users file reports" on public.reports for insert
  with check ((select auth.uid()) = reporter_id);
create policy "users see their reports" on public.reports for select
  using ((select auth.uid()) = reporter_id);

revoke update, delete on public.reports from anon, authenticated;

-- At most 20 reports a day per person, so reporting cannot be used to flood moderators.
create function public.limit_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.reports
      where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Report limit reached for today';
  end if;
  return new;
end;
$$;

create trigger reports_limit before insert on public.reports
  for each row execute function public.limit_reports();

-- Account deletion -------------------------------------------------------------

-- A deleted account's comments that others replied to stay as placeholders.
alter table public.comments alter column author_id drop not null;
alter table public.comments drop constraint comments_author_id_fkey;
alter table public.comments add constraint comments_author_id_fkey
  foreign key (author_id) references public.profiles (id) on delete set null;

-- Run just before deleting the auth user: blank comments others replied to and remove the
-- rest, so the cascade that follows never takes other people's replies with it.
create function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.comments c set body = '', deleted_at = coalesce(c.deleted_at, now())
  where c.author_id = p_user
    and exists (select 1 from public.comments r where r.parent_id = c.id and r.author_id is distinct from p_user);
  delete from public.comments where author_id = p_user and deleted_at is null;
end;
$$;

revoke execute on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

-- ================================================================================================
-- 20261011000000_block_visibility.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261011100000_delete_account.sql
-- ================================================================================================

-- Deleting an account in one transaction: keep other people's replies (see
-- prepare_account_deletion), then remove the sign-in user, which cascades through the profile
-- to posts, follows, reactions, notifications, blocks and reports. Either all of it happens or
-- none of it does. Images in storage are removed by the app server afterwards.
create function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

revoke execute on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;

-- ================================================================================================
-- 20261012000000_reading_time.sql
-- ================================================================================================

-- Reading time and "updated" dates. Both are kept by the database: word_count alongside the
-- search index, edited_at whenever a live post's title or text changes.

alter table public.posts add column word_count int not null default 0;
alter table public.posts add column edited_at timestamptz;

create or replace function public.posts_search_vector() returns trigger
language plpgsql as $$
declare
  body text := left(public.doc_text(new.content), 100000);
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('simple', coalesce(new.excerpt, '')), 'B')
    || setweight(to_tsvector('simple', body), 'C');
  new.word_count := case
    when btrim(body) = '' then 0
    else coalesce(array_length(regexp_split_to_array(btrim(body), '\s+'), 1), 0)
  end;
  return new;
end;
$$;

update public.posts set title = title;

-- A change to a post readers can already see counts as an edit; drafts and pending edits don't.
create function public.set_edited_at() returns trigger
language plpgsql as $$
begin
  if (old.status in ('published', 'hidden') or (old.status = 'scheduled' and old.scheduled_at <= now()))
     and new.status <> 'draft'
     and (new.title is distinct from old.title or new.content is distinct from old.content) then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger posts_edited_at before update of title, content on public.posts
  for each row execute function public.set_edited_at();

-- Lists carry both, so cards can show reading time.
create or replace view public.listed_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at
from public.posts p
where public.post_is_listed(p);

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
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

grant select on public.trending_posts to anon, authenticated;

-- ================================================================================================
-- 20261012100000_handle_history.sql
-- ================================================================================================

-- Changing a handle keeps old links working. The old handle redirects to the blog's new one
-- until someone else takes it. For the first 30 days only its previous owner can take it back,
-- so nobody can grab a known handle the moment it's freed and receive its readers, feed
-- subscribers and @mentions.

create table public.handle_history (
  handle public.citext primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  changed_at timestamptz not null default now()
);

create index handle_history_by_profile on public.handle_history (profile_id, changed_at desc);

alter table public.handle_history enable row level security;

-- Old handles were public addresses, and redirects reveal them anyway.
create policy "old handles are public" on public.handle_history for select using (true);
revoke insert, update, delete on public.handle_history from anon, authenticated;

-- How long a released handle stays reserved for its previous owner. Set to 0 to free handles
-- immediately (redirects still work until someone takes the handle).
create function public.handle_hold() returns interval
language sql immutable as $$ select interval '30 days' $$;

create function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many.
  if (select count(*) from public.handle_history
      where profile_id = new.id and changed_at > now() - interval '30 days') >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

create trigger profiles_check_handle before update of handle on public.profiles
  for each row execute function public.check_handle_change();

create function public.record_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.handle = old.handle then
    return new;
  end if;
  -- A handle in use is nobody's old handle any more: its redirect ends.
  delete from public.handle_history where handle = new.handle;
  insert into public.handle_history (handle, profile_id) values (old.handle, new.id)
  on conflict (handle) do update set profile_id = excluded.profile_id, changed_at = now();
  return new;
end;
$$;

create trigger profiles_record_handle after update of handle on public.profiles
  for each row execute function public.record_handle_change();

-- ================================================================================================
-- 20261013000000_reposts.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261013100000_imports.sql
-- ================================================================================================

-- Imported posts remember where they came from, so the same post isn't imported twice.
alter table public.posts add column imported_from text
  check (imported_from is null or char_length(imported_from) <= 500);

create unique index posts_imported_once on public.posts (author_id, imported_from)
  where imported_from is not null;

grant insert (imported_from) on public.posts to authenticated;

-- ================================================================================================
-- 20261014000000_handle_onboarding.sql
-- ================================================================================================

-- Choosing a handle: placeholder handles (user-<16 hex>, given at sign-up) are free to leave,
-- and some handles can't be chosen at all.

create function public.is_placeholder_handle(p_handle text) returns boolean
language sql immutable as $$
  select p_handle ~ '^user-[0-9a-f]{16}$';
$$;

-- Names that would read as Quire itself speaking, or as staff.
create function public.is_reserved_handle(p_handle text) returns boolean
language sql immutable as $$
  select lower(p_handle) in (
    'quire', 'quireblog', 'admin', 'administrator', 'root', 'system', 'staff', 'team', 'official',
    'support', 'help', 'security', 'moderator', 'moderators', 'mod', 'mods', 'abuse', 'legal',
    'privacy', 'about', 'settings', 'login', 'signup', 'api', 'www', 'mail', 'news', 'blog',
    'null', 'undefined', 'deleted', 'anonymous', 'everyone'
  );
$$;

create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  if public.is_placeholder_handle(new.handle) or public.is_reserved_handle(new.handle) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many. Leaving the
  -- placeholder doesn't count.
  if not public.is_placeholder_handle(old.handle)
     and (select count(*) from public.handle_history
          where profile_id = new.id and changed_at > now() - interval '30 days'
            and not public.is_placeholder_handle(handle)) >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

-- Whether the caller could take this handle right now, for live feedback while choosing.
-- Expects a lower-case handle.
create function public.handle_status(p_handle text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_handle !~ '^[a-z0-9_-]{3,32}$' then 'invalid'
    when public.is_placeholder_handle(p_handle) or public.is_reserved_handle(p_handle) then 'reserved'
    when exists (
      select 1 from public.profiles
      where handle = p_handle::public.citext and id <> (select auth.uid())
    ) then 'taken'
    when exists (
      select 1 from public.handle_history h
      where h.handle = p_handle::public.citext and h.profile_id <> (select auth.uid())
        and h.changed_at > now() - public.handle_hold()
    ) then 'held'
    else 'available'
  end;
$$;

grant execute on function public.handle_status(text) to authenticated;

-- ================================================================================================
-- 20261015000000_topics.sql
-- ================================================================================================

-- Topics: a curated list (free-form tags splinter and invite spam). A post has up to three;
-- readers follow topics to shape their For you feed.

create table public.topics (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  position smallint not null default 0
);

insert into public.topics (slug, name, position) values
  ('technology', 'Technology', 1),
  ('programming', 'Programming', 2),
  ('design', 'Design', 3),
  ('science', 'Science', 4),
  ('books', 'Books', 5),
  ('writing', 'Writing', 6),
  ('culture', 'Culture', 7),
  ('film', 'Film & TV', 8),
  ('music', 'Music', 9),
  ('art', 'Art', 10),
  ('photography', 'Photography', 11),
  ('travel', 'Travel', 12),
  ('food', 'Food', 13),
  ('health', 'Health', 14),
  ('psychology', 'Psychology', 15),
  ('philosophy', 'Philosophy', 16),
  ('history', 'History', 17),
  ('society', 'Society', 18),
  ('economics', 'Economics', 19),
  ('business', 'Business', 20),
  ('education', 'Education', 21),
  ('games', 'Games', 22),
  ('sport', 'Sport', 23),
  ('nature', 'Nature', 24),
  ('life', 'Life', 25);

alter table public.topics enable row level security;
create policy "topics are public" on public.topics for select using (true);
revoke insert, update, delete on public.topics from anon, authenticated;

create table public.post_topics (
  post_id uuid not null references public.posts (id) on delete cascade,
  topic text not null references public.topics (slug) on update cascade on delete cascade,
  primary key (post_id, topic)
);

create index post_topics_by_topic on public.post_topics (topic, post_id);

alter table public.post_topics enable row level security;
create policy "topics of visible posts are public" on public.post_topics for select
  using (public.post_visible(post_id));
-- Written only through set_post_topics.
revoke insert, update, delete on public.post_topics from anon, authenticated;

create function public.set_post_topics(p_post_id uuid, p_topics text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.posts where id = p_post_id and author_id = (select auth.uid())
  ) then
    raise exception 'Not your post';
  end if;
  if coalesce(cardinality(p_topics), 0) > 3 then
    raise exception 'At most three topics';
  end if;
  if exists (
    select 1 from unnest(p_topics) as t(slug)
    where not exists (select 1 from public.topics where slug = t.slug)
  ) then
    raise exception 'Unknown topic';
  end if;
  delete from public.post_topics where post_id = p_post_id;
  insert into public.post_topics (post_id, topic)
  select p_post_id, t.slug from unnest(p_topics) as t(slug)
  on conflict do nothing;
end;
$$;

revoke execute on function public.set_post_topics(uuid, text[]) from public, anon;
grant execute on function public.set_post_topics(uuid, text[]) to authenticated;

create table public.topic_follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null references public.topics (slug) on update cascade on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic)
);

alter table public.topic_follows enable row level security;
-- What you follow shapes your feed; it's yours alone.
create policy "users see their topics" on public.topic_follows for select
  using ((select auth.uid()) = user_id);
create policy "users follow topics" on public.topic_follows for insert
  with check ((select auth.uid()) = user_id);
create policy "users unfollow topics" on public.topic_follows for delete
  using ((select auth.uid()) = user_id);
revoke insert, update on public.topic_follows from anon, authenticated;
grant insert (user_id, topic) on public.topic_follows to authenticated;

-- Public numbers per topic (counts only; who follows what stays private).
create view public.topic_stats as
select t.slug, t.name, t.position,
  (select count(*) from public.topic_follows f where f.topic = t.slug)::int as followers,
  (select count(*) from public.post_topics pt
     join public.posts p on p.id = pt.post_id
     where pt.topic = t.slug and public.post_is_listed(p))::int as posts
from public.topics t;

grant select on public.topic_stats to anon, authenticated;

-- ================================================================================================
-- 20261015100000_moderation.sql
-- ================================================================================================

-- Moderation: moderators and an audit log, hiding posts and removing comments (reversibly),
-- suspensions, automatic hiding after several reports, and limits for new accounts.

-- Clients only ever choose content, never dates or states: without this, a backdated
-- created_at would slip past every "per hour" or "per day" limit below.
revoke insert on public.comments from anon, authenticated;
grant insert (post_id, author_id, parent_id, body) on public.comments to authenticated;
revoke insert, update on public.reactions from anon, authenticated;
grant insert (post_id, user_id, emoji) on public.reactions to authenticated;
revoke insert, update on public.follows from anon, authenticated;
grant insert (follower_id, followee_id) on public.follows to authenticated;
revoke insert on public.reports from anon, authenticated;
grant insert (reporter_id, target_type, target_id, reason, details) on public.reports to authenticated;

-- Moderators ---------------------------------------------------------------------

create table public.moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null default 'moderator' check (role in ('moderator', 'admin')),
  created_at timestamptz not null default now()
);

-- Managed in the dashboard (service role) only.
alter table public.moderators enable row level security;

create function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()));
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.moderators where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

grant execute on function public.is_moderator() to authenticated;

-- Every decision, kept. Removed comment text lives here (snapshot) so it can be restored.
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  moderator_id uuid references public.profiles (id) on delete set null, -- null: automatic
  action text not null check (action in (
    'hide_post', 'restore_post', 'remove_comment', 'restore_comment',
    'suspend', 'unsuspend', 'dismiss', 'auto_hide'
  )),
  target_type text not null check (target_type in ('post', 'comment', 'profile')),
  target_id text not null,
  reason text not null default '' check (char_length(reason) <= 500),
  snapshot jsonb,
  created_at timestamptz not null default now()
);

create index moderation_actions_recent on public.moderation_actions (created_at desc);
create index moderation_actions_by_target on public.moderation_actions (target_type, target_id, created_at desc);

alter table public.moderation_actions enable row level security;
create policy "moderators read the log" on public.moderation_actions for select
  using (public.is_moderator());

-- Moderators see every report; reporters still see their own.
create policy "moderators read reports" on public.reports for select
  using (public.is_moderator());

-- Suspensions ----------------------------------------------------------------------

create table public.suspensions (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  until timestamptz, -- null: until lifted
  reason text not null default '' check (char_length(reason) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.suspensions enable row level security;
-- You can see your own suspension (and why); moderators work through functions.
create policy "users see their suspension" on public.suspensions for select
  using ((select auth.uid()) = profile_id);
create policy "moderators read suspensions" on public.suspensions for select
  using (public.is_moderator());

create function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.suspensions
    where profile_id = p_user and (until is null or until > now())
  );
$$;

-- Content states ----------------------------------------------------------------------

-- visible: normal. pending: hidden automatically after reports, awaiting review.
-- removed: hidden by a moderator. Clients can't write these (column grants).
alter table public.posts add column moderation text not null default 'visible'
  check (moderation in ('visible', 'pending', 'removed'));
alter table public.posts add column moderation_reason text not null default ''
  check (char_length(moderation_reason) <= 500);

alter table public.comments add column moderation text not null default 'visible'
  check (moderation in ('visible', 'pending', 'removed'));

-- A moderated comment's text is blanked (kept in the log), like a deleted one.
alter table public.comments drop constraint comments_body_check;
alter table public.comments add constraint comments_body_check
  check (deleted_at is not null or moderation <> 'visible' or char_length(btrim(body)) between 1 and 5000);

-- Readers only see posts that are visible and whose authors aren't suspended. Everything that
-- lists or opens posts (feeds, search, RSS, comments, reactions, reposts) goes through these.
create or replace function public.post_is_listed(p public.posts) returns boolean
language sql stable as $$
  select (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now()))
    and p.moderation = 'visible'
    and not public.is_suspended(p.author_id);
$$;

create or replace function public.post_is_open(p public.posts) returns boolean
language sql stable as $$
  select public.post_is_listed(p)
    or (p.status = 'hidden' and p.moderation = 'visible' and not public.is_suspended(p.author_id));
$$;

-- A moderated comment can't be edited back, replied to or liked.
drop policy "authors edit their comments" on public.comments;
create policy "authors edit their comments" on public.comments for update
  using ((select auth.uid()) = author_id and deleted_at is null and moderation = 'visible')
  with check ((select auth.uid()) = author_id);

drop policy "users like as themselves" on public.comment_likes;
create policy "users like as themselves" on public.comment_likes for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.comments c
      where c.id = comment_id and c.deleted_at is null and c.moderation = 'visible'
    )
  );

create or replace function public.check_comment_parent() returns trigger
language plpgsql as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.comments where id = new.parent_id;
  if not found or parent.post_id <> new.post_id or parent.deleted_at is not null
     or parent.moderation <> 'visible' then
    raise exception 'A reply must be on the same post as a comment that still exists';
  end if;
  if parent.parent_id is not null then
    new.parent_id := parent.parent_id;
  end if;
  return new;
end;
$$;

-- Notices to the people affected (no moderator is named) ----------------------------

create function public.notify_moderation(
  p_recipient uuid,
  p_kind text,
  p_post uuid,
  p_comment bigint,
  p_reason text
) returns void
language sql security definer set search_path = '' as $$
  -- The actor is the recipient: moderators act as "Quire", not as themselves.
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, data)
  select p_recipient, p_recipient, p_kind, p_post, p_comment,
    jsonb_build_object('reason', left(coalesce(p_reason, ''), 500))
  where p_recipient is not null;
$$;

revoke execute on function public.notify_moderation(uuid, text, uuid, bigint, text) from public, anon, authenticated;

-- Moderator actions (each checks the caller) ------------------------------------------

create function public.require_moderator() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_moderator() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
end;
$$;

-- Close the open reports about something, as resolved (acted on) or dismissed.
create function public.close_reports(p_type text, p_id text, p_status text) returns void
language sql security definer set search_path = '' as $$
  update public.reports set status = p_status
  where target_type = p_type and target_id = p_id and status = 'open';
$$;

revoke execute on function public.close_reports(text, text, text) from public, anon, authenticated;

create function public.moderate_post(p_post uuid, p_hide boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_state text;
  author uuid;
  why text := left(coalesce(p_reason, ''), 500);
begin
  perform public.require_moderator();
  select moderation, author_id into current_state, author from public.posts
  where id = p_post for update;
  if not found then
    raise exception 'No such post';
  end if;
  if p_hide then
    update public.posts set moderation = 'removed', moderation_reason = why where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'hide_post', 'post', p_post::text, why);
    perform public.close_reports('post', p_post::text, 'resolved');
    if current_state <> 'removed' then
      perform public.notify_moderation(author, 'post_hidden', p_post, null, why);
    end if;
  elsif current_state = 'visible' then
    -- Nothing to restore: this just clears the reports.
    perform public.close_reports('post', p_post::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'post', p_post::text, why);
  else
    update public.posts set moderation = 'visible', moderation_reason = '' where id = p_post;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'restore_post', 'post', p_post::text, why);
    perform public.close_reports('post', p_post::text, 'dismissed');
    perform public.notify_moderation(author, 'post_restored', p_post, null, why);
  end if;
end;
$$;

-- Blank a comment, keeping its text in the log so it can be restored.
create function public.take_down_comment(
  p_comment bigint, p_state text, p_moderator uuid, p_action text, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment for update;
  if not found then
    raise exception 'No such comment';
  end if;
  if c.moderation = 'visible' then
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500),
            jsonb_build_object('body', c.body));
    update public.comments set moderation = p_state, body = '' where id = p_comment;
    delete from public.comment_likes where comment_id = p_comment;
  elsif c.moderation <> p_state then
    -- pending -> removed: the text is already in the log.
    update public.comments set moderation = p_state where id = p_comment;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  end if;
  return c.author_id;
end;
$$;

revoke execute on function public.take_down_comment(bigint, text, uuid, text, text) from public, anon, authenticated;

create function public.moderate_comment(p_comment bigint, p_remove boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
  saved jsonb;
begin
  perform public.require_moderator();
  select * into c from public.comments where id = p_comment;
  if not found then
    raise exception 'No such comment';
  end if;
  if p_remove then
    perform public.take_down_comment(p_comment, 'removed', (select auth.uid()), 'remove_comment', p_reason);
    perform public.close_reports('comment', p_comment::text, 'resolved');
    if c.moderation <> 'removed' then
      perform public.notify_moderation(c.author_id, 'comment_removed', c.post_id, p_comment, p_reason);
    end if;
    return;
  end if;
  if c.moderation = 'visible' then
    -- Nothing to restore: this just clears the reports.
    perform public.close_reports('comment', p_comment::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
    return;
  end if;
  select snapshot into saved from public.moderation_actions
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body'
  order by created_at desc limit 1;
  update public.comments
  set moderation = 'visible', body = coalesce(saved ->> 'body', '')
  where id = p_comment;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'restore_comment', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  perform public.close_reports('comment', p_comment::text, 'dismissed');
  perform public.notify_moderation(c.author_id, 'comment_restored', c.post_id, p_comment, p_reason);
end;
$$;

create function public.suspend_account(p_user uuid, p_until timestamptz, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot suspend yourself';
  end if;
  -- Moderators answer to admins: only an admin can suspend one.
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can suspend moderators' using errcode = '42501';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'A suspension must end in the future';
  end if;
  insert into public.suspensions (profile_id, until, reason, created_by)
  values (p_user, p_until, left(coalesce(p_reason, ''), 500), (select auth.uid()))
  on conflict (profile_id) do update
    set until = excluded.until, reason = excluded.reason,
        created_by = excluded.created_by, created_at = now();
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
  values ((select auth.uid()), 'suspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500),
          jsonb_build_object('until', p_until));
  perform public.close_reports('profile', p_user::text, 'resolved');
  perform public.notify_moderation(p_user, 'account_suspended', null, null, p_reason);
end;
$$;

create function public.unsuspend_account(p_user uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  delete from public.suspensions where profile_id = p_user;
  if not found then
    return;
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'unsuspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500));
  perform public.notify_moderation(p_user, 'account_restored', null, null, p_reason);
end;
$$;

create function public.dismiss_reports(p_type text, p_id text, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_type not in ('post', 'comment', 'profile') then
    raise exception 'Unknown target';
  end if;
  perform public.close_reports(p_type, p_id, 'dismissed');
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'dismiss', p_type, p_id, left(coalesce(p_reason, ''), 500));
end;
$$;

revoke execute on function public.moderate_post(uuid, boolean, text) from public, anon;
revoke execute on function public.moderate_comment(bigint, boolean, text) from public, anon;
revoke execute on function public.suspend_account(uuid, timestamptz, text) from public, anon;
revoke execute on function public.unsuspend_account(uuid, text) from public, anon;
revoke execute on function public.dismiss_reports(text, text, text) from public, anon;
grant execute on function public.moderate_post(uuid, boolean, text) to authenticated;
grant execute on function public.moderate_comment(bigint, boolean, text) to authenticated;
grant execute on function public.suspend_account(uuid, timestamptz, text) to authenticated;
grant execute on function public.unsuspend_account(uuid, text) to authenticated;
grant execute on function public.dismiss_reports(text, text, text) to authenticated;

-- The queue: open reports grouped by what they're about, most reported first.
create function public.moderation_queue(p_limit int default 50)
returns table (
  target_type text,
  target_id text,
  reports int,
  reasons text[],
  details text[],
  first_at timestamptz,
  last_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  select r.target_type, r.target_id, count(*)::int,
    array_agg(distinct r.reason),
    (array_agg(r.details order by r.created_at desc) filter (where r.details <> ''))[1:5],
    min(r.created_at), max(r.created_at)
  from public.reports r
  where r.status = 'open'
  group by r.target_type, r.target_id
  order by count(*) desc, max(r.created_at) desc
  limit least(greatest(p_limit, 1), 200);
end;
$$;

revoke execute on function public.moderation_queue(int) from public, anon;
grant execute on function public.moderation_queue(int) to authenticated;

-- Automatic hiding ----------------------------------------------------------------------

-- Three different established accounts (older than two days, not suspended) reporting the same
-- post or comment hide it until a moderator looks. Moderators' own content is exempt.
create function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
begin
  if new.target_type not in ('post', 'comment') then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id);
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible'
      and not exists (select 1 from public.moderators m where m.user_id = posts.author_id)
    returning author_id into author;
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    if exists (
      select 1 from public.comments c
      where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
        and not exists (select 1 from public.moderators m where m.user_id = c.author_id)
    ) then
      author := public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                         'Reported by several readers');
      perform public.notify_moderation(author, 'comment_pending',
        (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
    end if;
  end if;
  return new;
end;
$$;

create trigger reports_auto_hide after insert on public.reports
  for each row execute function public.auto_hide_reported();

-- Suspensions and limits for new accounts -------------------------------------------------

-- Before anything a person adds (comments, reactions, follows, reposts, reports, likes): not
-- while suspended, and not faster than a person reasonably would. Accounts younger than a day
-- get tighter limits. tg_argv: actor column, then hourly limits for new and other accounts
-- (0 means no limit, for tables without dates).
create function public.guard_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  new_account boolean;
  hourly int;
  recent int;
begin
  if public.is_service_role() then
    return new;
  end if;
  if public.is_suspended(actor) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = actor;
  hourly := tg_argv[2]::int;
  if new_account then
    hourly := tg_argv[1]::int;
  end if;
  if hourly > 0 then
    execute format(
      'select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 hour''',
      tg_table_schema, tg_table_name, tg_argv[0])
    into recent using actor;
    if recent >= hourly then
      raise exception 'Too many in a short time' using errcode = 'P0001', hint = 'rate_limited';
    end if;
  end if;
  return new;
end;
$$;

create trigger comments_guard before insert on public.comments
  for each row execute function public.guard_activity('author_id', '10', '60');
create trigger reactions_guard before insert on public.reactions
  for each row execute function public.guard_activity('user_id', '60', '300');
create trigger follows_guard before insert on public.follows
  for each row execute function public.guard_activity('follower_id', '30', '200');
create trigger reposts_guard before insert on public.reposts
  for each row execute function public.guard_activity('user_id', '10', '60');
create trigger comment_likes_guard before insert on public.comment_likes
  for each row execute function public.guard_activity('user_id', '0', '0');
create trigger reports_guard before insert on public.reports
  for each row execute function public.guard_activity('reporter_id', '0', '0');

-- Publishing: not while suspended, and a daily cap (3 for accounts younger than a day).
create function public.guard_publishing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_account boolean;
  published int;
  daily int;
begin
  -- Only authors acting on their own posts (not moderators hiding them, not the system).
  if public.is_service_role() or new.status = 'draft'
     or new.author_id is distinct from (select auth.uid()) then
    return new;
  end if;
  if public.is_suspended(new.author_id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    return new; -- Already out: an edit, not a new post.
  end if;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = new.author_id;
  select count(*) into published from public.posts
  where author_id = new.author_id and id <> new.id and status <> 'draft'
    and published_at > now() - interval '1 day';
  daily := 20;
  if new_account then
    daily := 3;
  end if;
  if published >= daily then
    raise exception 'Too many posts today' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  return new;
end;
$$;

create trigger posts_guard before insert or update on public.posts
  for each row execute function public.guard_publishing();

-- A suspended account can't change its public profile either (the account can still sign in,
-- export its data or delete itself).
create function public.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_service_role() and public.is_suspended(new.id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();

-- Notices from moderation come from Quire itself, recorded with the recipient as the actor so no
-- moderator is named. Everything else still can't be sent to yourself.
alter table public.notifications drop constraint notifications_check;
alter table public.notifications add constraint notifications_check check (
  recipient_id <> actor_id
  or kind in ('post_hidden', 'post_restored', 'post_pending', 'comment_removed',
              'comment_restored', 'comment_pending', 'account_suspended', 'account_restored')
);

-- Dismissing means the reports were unfounded: anything hidden automatically comes back (a
-- moderator's own removal stays until restored on purpose).
create or replace function public.dismiss_reports(p_type text, p_id text, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_type not in ('post', 'comment', 'profile') then
    raise exception 'Unknown target';
  end if;
  if p_type = 'post' and p_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and exists (select 1 from public.posts where id = p_id::uuid and moderation = 'pending') then
    perform public.moderate_post(p_id::uuid, false, p_reason);
    return;
  end if;
  if p_type = 'comment' and p_id ~ '^[1-9][0-9]{0,17}$'
     and exists (select 1 from public.comments where id = p_id::bigint and moderation = 'pending') then
    perform public.moderate_comment(p_id::bigint, false, p_reason);
    return;
  end if;
  perform public.close_reports(p_type, p_id, 'dismissed');
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'dismiss', p_type, p_id, left(coalesce(p_reason, ''), 500));
end;
$$;

-- Which of these accounts are suspended right now (comment threads hide their words). Reveals no
-- reasons or dates, which stay private to the person and moderators.
create function public.suspended_among(p_users uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.profile_id from public.suspensions s
  where s.profile_id = any (p_users[1:1000]) and (s.until is null or s.until > now());
$$;

grant execute on function public.suspended_among(uuid[]) to anon, authenticated;

-- ================================================================================================
-- 20261015200000_discovery_v2.sql
-- ================================================================================================

-- Discovery: For you, a fairer Trending, smarter Who to follow and Read next, topic feeds.
--
-- Shared ideas:
-- * Engagement counts people, not actions: distinct readers who reacted, commented or reposted,
--   never the author's own. Views count logarithmically so they can't drown out the rest.
-- * Freshness decays with age in hours.
-- * One author can't fill a list: each further post of theirs counts for less.
-- * People you blocked, and people who blocked you, don't appear. Moderated posts and suspended
--   authors are already left out by listed_posts.

-- Your own reading history, so For you can lower what you've read (signed-in views are keyed
-- 'u:<user id>').
create policy "readers see their own views" on public.post_view_events for select
  using (viewer = 'u:' || (select auth.uid())::text);

create function public.blocked_either_way(p_viewer uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_viewer is not null and exists (
    select 1 from public.blocks
    where (blocker_id = p_viewer and blocked_id = p_author)
       or (blocker_id = p_author and blocked_id = p_viewer)
  );
$$;

-- Distinct people (other than the author) who engaged with a post.
create function public.post_engagement(p_post uuid, p_author uuid)
returns table (reactors int, commenters int, reposters int)
language sql stable security invoker as $$
  select
    (select count(distinct r.user_id)::int from public.reactions r
      where r.post_id = p_post and r.user_id <> p_author),
    (select count(distinct c.author_id)::int from public.comments c
      where c.post_id = p_post and c.author_id <> p_author
        and c.deleted_at is null and c.moderation = 'visible'),
    (select count(*)::int from public.reposts rp where rp.post_id = p_post);
$$;

-- Trending ----------------------------------------------------------------------------

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as (
  select l.*,
    (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
      / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and not public.blocked_either_way((select auth.uid()), l.author_id)
)
select s.*,
  s.raw * power(0.5, row_number() over (partition by s.author_id order by s.raw desc) - 1) as score
from scored s;

grant select on public.trending_posts to anon, authenticated;

-- For you ---------------------------------------------------------------------------------

-- Ranked for the signed-in reader: closeness (blogs and topics they follow, people they follow
-- who engaged) times quality times freshness, lowered for posts they've read. With nothing
-- followed yet it falls back to quality and freshness alone. Each row says why it's there.
create function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (post_id uuid, reason text, reason_topic text, reason_user uuid, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_either_way((select id from me), l.author_id)
    order by l.live_at desc
    limit 1000
  ),
  signals as (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.one as friend,
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count, (array_agg(x.who))[1] as one
      from (
        select r.user_id as who from public.reactions r where r.post_id = c.id
        union
        select cm.author_id from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
        union
        select rp.user_id from public.reposts rp where rp.post_id = c.id
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
    ) friends
  ),
  scored as (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(extract(epoch from (now() - s.live_at)) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, row_number() over (partition by r.author_id order by r.raw desc) - 1) as final
    from scored r
  )
  select r.id,
    case
      when r.by_followed then 'following'
      when r.friend_count > 0 then 'friends'
      when r.topic_hits > 0 then 'topic'
      else 'popular'
    end,
    r.hit_topic,
    r.friend,
    r.final
  from ranked r
  order by r.final desc, r.id
  offset least(greatest(p_offset, 0), 500)
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.for_you_feed(int, int) from public, anon;
grant execute on function public.for_you_feed(int, int) to authenticated;

-- Who to follow -------------------------------------------------------------------------

-- Blogs followed by people you follow, blogs writing in your topics, then popular ones; only
-- active blogs with a chosen handle, never ones you follow, blocked or suspended.
create function public.suggested_blogs(p_limit int default 5)
returns table (profile_id uuid, reason text, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  candidates as (
    select p.id from public.profiles p
    where p.id is distinct from (select id from me)
      and p.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not public.blocked_either_way((select id from me), p.id)
      and exists (select 1 from public.listed_posts l where l.author_id = p.id)
  ),
  scored as (
    select c.id,
      (select count(*) from public.follows f
        where f.followee_id = c.id and f.follower_id in (select id from followed))::int as mutual,
      (select count(*) from public.post_topics pt
        join public.listed_posts l on l.id = pt.post_id
        where l.author_id = c.id and l.live_at > now() - interval '90 days'
          and pt.topic in (select topic from my_topics))::int as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

grant execute on function public.suggested_blogs(int) to anon, authenticated;

-- Read next -------------------------------------------------------------------------------

-- Posts sharing the most topics with this one, and the author's other posts, nudged by
-- quality; fresher posts edge ahead gently.
create function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select l.author_id from public.listed_posts l where l.id = p_post
    union all
    -- Hidden posts aren't listed, but readers with the link still get suggestions.
    select p.author_id from public.posts p where p.id = p_post and public.post_is_open(p)
    limit 1
  ),
  source_topics as (
    select pt.topic from public.post_topics pt where pt.post_id = p_post
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic in (select topic from source_topics))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id <> p_post
      and l.live_at > now() - interval '365 days'
      and not public.blocked_either_way((select auth.uid()), l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(extract(epoch from (now() - c.live_at)) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

grant execute on function public.related_posts(uuid, int) to anon, authenticated;

-- Topic feeds -----------------------------------------------------------------------------

-- 'top': engagement and freshness over 90 days (topics are quieter than the whole site);
-- 'latest': newest first.
create function public.topic_posts(
  p_topic text,
  p_sort text default 'top',
  p_offset int default 0,
  p_limit int default 20
) returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with candidates as (
    select l.* from public.listed_posts l
    join public.post_topics pt on pt.post_id = l.id and pt.topic = p_topic
    where not public.blocked_either_way((select auth.uid()), l.author_id)
      and (p_sort = 'latest' or l.live_at > now() - interval '90 days')
  ),
  scored as (
    select c.id, c.author_id, c.live_at,
      (1 + ln(1 + c.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(extract(epoch from (now() - c.live_at)) / 3600 + 2, 1.3) as raw
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
  )
  select s.id,
    case
      when p_sort = 'latest' then extract(epoch from s.live_at)::float8
      else s.raw * power(0.6, row_number() over (partition by s.author_id order by s.raw desc) - 1)
    end
  from scored s
  order by 2 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.topic_posts(text, text, int, int) to anon, authenticated;

-- ================================================================================================
-- 20261015300000_review_fixes.sql
-- ================================================================================================

-- Fixes from an independent review of topics, discovery and moderation.

-- Moderators -----------------------------------------------------------------------------

-- A suspended moderator has no powers until the suspension ends.
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = (select auth.uid()))
    and not public.is_suspended((select auth.uid()));
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.moderators where user_id = (select auth.uid()) and role = 'admin'
  ) and not public.is_suspended((select auth.uid()));
$$;

-- Who acted stays on record even if that moderator later deletes their account.
alter table public.moderation_actions add column moderator_handle text;

create function public.record_moderator_handle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.moderator_handle := (select handle from public.profiles where id = new.moderator_id);
  return new;
end;
$$;

create trigger moderation_actions_handle before insert on public.moderation_actions
  for each row execute function public.record_moderator_handle();

update public.moderation_actions a set moderator_handle = p.handle
from public.profiles p where p.id = a.moderator_id;

-- Suspensions ------------------------------------------------------------------------------

-- People see their own suspension (when and why) but not which moderator made it.
revoke select on public.suspensions from anon, authenticated;
grant select (profile_id, until, reason, created_at) on public.suspensions to authenticated;

-- A suspended person can't change what others see of them: comment text, the blog menu,
-- sections or images. Removing things stays possible (blanking a comment, deleting a link).
create function public.guard_suspended_caller() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() or not public.is_suspended((select auth.uid())) then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'comments' then
    -- Blanking (deleting) is fine; writing new words is not.
    if new.body = '' or new.body is not distinct from old.body then
      return new;
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
end;
$$;

create trigger comments_guard_suspended before update on public.comments
  for each row execute function public.guard_suspended_caller();
create trigger menu_links_guard_suspended before insert or update on public.menu_links
  for each row execute function public.guard_suspended_caller();
create trigger sections_guard_suspended before insert or update on public.sections
  for each row execute function public.guard_suspended_caller();

drop policy "users upload their own images" on storage.objects;
create policy "users upload their own images" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not public.is_suspended((select auth.uid()))
  );

-- A suspended person's reposts (and what they wrote with them) leave feeds.
drop policy "reposts of listed posts are public" on public.reposts;
create policy "reposts of listed posts are public" on public.reposts for select
  using (
    not public.is_suspended(user_id)
    and exists (select 1 from public.posts p where p.id = post_id and public.post_is_listed(p))
  );

-- Suspending never shortens a suspension already in force, and can take the person's comments
-- down with it (each kept in the log, restorable).
drop function public.suspend_account(uuid, timestamptz, text);
create function public.suspend_account(
  p_user uuid,
  p_until timestamptz,
  p_reason text default '',
  p_remove_comments boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_until timestamptz;
  active boolean;
  why text := left(coalesce(p_reason, ''), 500);
  comment_id bigint;
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot suspend yourself';
  end if;
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can suspend moderators' using errcode = '42501';
  end if;
  if p_until is not null and p_until <= now() then
    raise exception 'A suspension must end in the future';
  end if;
  select until, true into current_until, active from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if active and (current_until is null or (p_until is not null and current_until > p_until)) then
    p_until := current_until; -- Keep the longer one.
  end if;
  insert into public.suspensions (profile_id, until, reason, created_by)
  values (p_user, p_until, why, (select auth.uid()))
  on conflict (profile_id) do update
    set until = excluded.until, reason = excluded.reason,
        created_by = excluded.created_by, created_at = now();
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
  values ((select auth.uid()), 'suspend', 'profile', p_user::text, why,
          jsonb_build_object('until', p_until, 'removed_comments', p_remove_comments));
  if p_remove_comments then
    for comment_id in
      select id from public.comments
      where author_id = p_user and moderation = 'visible' and deleted_at is null
    loop
      perform public.take_down_comment(comment_id, 'removed', (select auth.uid()), 'remove_comment', why);
      perform public.close_reports('comment', comment_id::text, 'resolved');
    end loop;
  end if;
  perform public.close_reports('profile', p_user::text, 'resolved');
  perform public.notify_moderation(p_user, 'account_suspended', null, null, why);
end;
$$;

revoke execute on function public.suspend_account(uuid, timestamptz, text, boolean) from public, anon;
grant execute on function public.suspend_account(uuid, timestamptz, text, boolean) to authenticated;

-- Lifting: never your own, and a moderator's only by an admin.
create or replace function public.unsuspend_account(p_user uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  if p_user = (select auth.uid()) then
    raise exception 'You cannot lift your own suspension' using errcode = '42501';
  end if;
  if exists (select 1 from public.moderators where user_id = p_user) and not public.is_admin() then
    raise exception 'Only admins can lift a moderator''s suspension' using errcode = '42501';
  end if;
  delete from public.suspensions where profile_id = p_user;
  if not found then
    return;
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'unsuspend', 'profile', p_user::text, left(coalesce(p_reason, ''), 500));
  perform public.notify_moderation(p_user, 'account_restored', null, null, p_reason);
end;
$$;

-- Deleting the account doesn't escape a suspension: the address can't sign up again until it
-- ends. Only a hash of the address is kept.
create table public.suspended_signups (
  email_hash text primary key,
  until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.suspended_signups enable row level security; -- Server-side only.

create or replace function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.suspensions;
  email text;
begin
  select * into s from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if found then
    select u.email into email from auth.users u where u.id = p_user;
    if email is not null then
      insert into public.suspended_signups (email_hash, until)
      values (encode(sha256(convert_to(lower(email), 'UTF8')), 'hex'), s.until)
      on conflict (email_hash) do update set until = excluded.until;
    end if;
  end if;
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

revoke execute on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;

create or replace function public.create_profile_for_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and exists (
    select 1 from public.suspended_signups
    where email_hash = encode(sha256(convert_to(lower(new.email), 'UTF8')), 'hex')
      and (until is null or until > now())
  ) then
    raise exception 'This address belongs to a suspended account';
  end if;
  insert into public.profiles (id, handle)
  values (new.id, 'user-' || right(replace(new.id::text, '-', ''), 16));
  return new;
end;
$$;

-- Comments: restoring never brings back text its author deleted -----------------------------

-- A comment's saved text is forgotten when its author deletes it or their account.
create function public.forget_comment_text(p_comment bigint) returns void
language sql security definer set search_path = '' as $$
  update public.moderation_actions set snapshot = snapshot - 'body'
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body';
$$;

revoke execute on function public.forget_comment_text(bigint) from public, anon, authenticated;

create or replace function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  perform public.forget_comment_text(c.id);
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

create or replace function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.moderation_actions a set snapshot = a.snapshot - 'body'
  where a.target_type = 'comment' and a.snapshot ? 'body'
    and a.target_id in (select id::text from public.comments where author_id = p_user);
  update public.comments c set body = '', deleted_at = coalesce(c.deleted_at, now())
  where c.author_id = p_user
    and exists (select 1 from public.comments r where r.parent_id = c.id and r.author_id is distinct from p_user);
  delete from public.comments where author_id = p_user and deleted_at is null;
end;
$$;

-- Taking a comment down keeps its likes (new likes are refused while it's down; readers don't
-- see counts on hidden comments), so restoring brings it back whole.
create or replace function public.take_down_comment(
  p_comment bigint, p_state text, p_moderator uuid, p_action text, p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment for update;
  if not found then
    raise exception 'No such comment';
  end if;
  if c.moderation = 'visible' then
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason, snapshot)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500),
            case when c.deleted_at is null then jsonb_build_object('body', c.body) end);
    update public.comments set moderation = p_state, body = '' where id = p_comment;
  elsif c.moderation <> p_state then
    update public.comments set moderation = p_state where id = p_comment;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values (p_moderator, p_action, 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  end if;
  return c.author_id;
end;
$$;

create or replace function public.moderate_comment(p_comment bigint, p_remove boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
  saved jsonb;
begin
  perform public.require_moderator();
  select * into c from public.comments where id = p_comment;
  if not found then
    raise exception 'No such comment';
  end if;
  if p_remove then
    perform public.take_down_comment(p_comment, 'removed', (select auth.uid()), 'remove_comment', p_reason);
    perform public.close_reports('comment', p_comment::text, 'resolved');
    if c.moderation <> 'removed' then
      perform public.notify_moderation(c.author_id, 'comment_removed', c.post_id, p_comment, p_reason);
    end if;
    return;
  end if;
  if c.moderation = 'visible' then
    perform public.close_reports('comment', p_comment::text, 'dismissed');
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
    values ((select auth.uid()), 'dismiss', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
    return;
  end if;
  select snapshot into saved from public.moderation_actions
  where target_type = 'comment' and target_id = p_comment::text and snapshot ? 'body'
  order by created_at desc limit 1;
  -- Text its author deleted (or a deleted account's) stays gone.
  update public.comments
  set moderation = 'visible',
      body = case when c.deleted_at is null then coalesce(saved ->> 'body', '') else '' end
  where id = p_comment;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), 'restore_comment', 'comment', p_comment::text, left(coalesce(p_reason, ''), 500));
  perform public.close_reports('comment', p_comment::text, 'dismissed');
  if c.author_id is not null then
    perform public.notify_moderation(c.author_id, 'comment_restored', c.post_id, p_comment, p_reason);
  end if;
end;
$$;

-- Reports and automatic hiding ---------------------------------------------------------------

-- You can only report what you can see.
create function public.check_report_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() then
    return new;
  end if;
  if new.target_type = 'post' then
    if new.target_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.posts p where p.id = new.target_id::uuid and public.post_is_open(p)) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif new.target_type = 'comment' then
    if new.target_id !~ '^[1-9][0-9]{0,17}$'
       or not exists (
         select 1 from public.comments c
         where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
           and public.post_visible(c.post_id)
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.profiles where id::text = new.target_id) then
    raise exception 'Nothing to report' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger reports_check_target before insert on public.reports
  for each row execute function public.check_report_target();

-- Automatic hiding ignores reporters the author has blocked, and doesn't second-guess a
-- moderator who already looked at the same thing in the last 30 days.
create or replace function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
begin
  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.author_id into author from public.posts p where p.id = new.target_id::uuid;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    select c.author_id into author from public.comments c where c.id = new.target_id::bigint;
  else
    return new;
  end if;
  if author is null or exists (select 1 from public.moderators m where m.user_id = author) then
    return new;
  end if;
  if exists (
    select 1 from public.moderation_actions a
    where a.target_type = new.target_type and a.target_id = new.target_id
      and a.moderator_id is not null and a.created_at > now() - interval '30 days'
  ) then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id)
    and not exists (
      select 1 from public.blocks b where b.blocker_id = author and b.blocked_id = r.reporter_id
    );
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif exists (
    select 1 from public.comments c
    where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
  ) then
    perform public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                     'Reported by several readers');
    perform public.notify_moderation(author, 'comment_pending',
      (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
  end if;
  return new;
end;
$$;

-- Publishing: the daily cap counts posts that went out, not ones scheduled for later.
create or replace function public.guard_publishing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_account boolean;
  published int;
  daily int;
begin
  -- Only authors acting on their own posts (not moderators hiding them, not the system).
  if public.is_service_role() or new.status = 'draft'
     or new.author_id is distinct from (select auth.uid()) then
    return new;
  end if;
  if public.is_suspended(new.author_id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    return new; -- Already out: an edit, not a new post.
  end if;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = new.author_id;
  select count(*) into published from public.posts
  where author_id = new.author_id and id <> new.id and status <> 'draft'
    and published_at > now() - interval '1 day' and published_at <= now();
  daily := 20;
  if new_account then
    daily := 3;
  end if;
  if published >= daily then
    raise exception 'Too many posts today' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  return new;
end;
$$;

-- Moderators can open what they review (never drafts) ---------------------------------------

create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.post_is_open(p) or p.author_id = (select auth.uid())
         or (p.status <> 'draft' and public.is_moderator()));
$$;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid())
           or (p.status <> 'draft' and public.is_moderator()))
  );
$$;

-- Blocks: nobody can ask the database who blocked whom ---------------------------------------

-- Both answer only about the caller.
create function public.blocks_me(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.blocks where blocker_id = p_user and blocked_id = (select auth.uid())
  );
$$;

create function public.blocked_with_me(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.blocks
    where (blocker_id = (select auth.uid()) and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = (select auth.uid()))
  );
$$;

drop policy "users follow as themselves" on public.follows;
create policy "users follow as themselves" on public.follows for insert
  with check ((select auth.uid()) = follower_id and not public.blocked_with_me(followee_id));

drop policy "users repost as themselves" on public.reposts;
create policy "users repost as themselves" on public.reposts for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.posts p
      where p.id = post_id
        and public.post_is_listed(p)
        and p.author_id <> (select auth.uid())
        and not public.blocks_me(p.author_id)
    )
  );

-- Discovery, rebuilt for correctness and speed --------------------------------------------------

-- Distinct people (not the author, not suspended) who engaged with a post.
create or replace function public.post_engagement(p_post uuid, p_author uuid)
returns table (reactors int, commenters int, reposters int)
language sql stable security invoker as $$
  select
    (select count(distinct r.user_id)::int from public.reactions r
      where r.post_id = p_post and r.user_id <> p_author and not public.is_suspended(r.user_id)),
    (select count(distinct c.author_id)::int from public.comments c
      where c.post_id = p_post and c.author_id <> p_author
        and c.deleted_at is null and c.moderation = 'visible'
        and not public.is_suspended(c.author_id)),
    -- Suspended people's reposts are already hidden by row-level security.
    (select count(*)::int from public.reposts rp where rp.post_id = p_post);
$$;

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as materialized (
  select l.*,
    (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
      / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and not public.blocked_with_me(l.author_id)
)
select s.*,
  s.raw * power(0.5, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)) as score
from scored s;

grant select on public.trending_posts to anon, authenticated;

drop function public.for_you_feed(int, int);
create function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (
  post_id uuid,
  reason text,
  reason_topic text,
  reason_user uuid,
  reason_kind text,
  score float8
)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  -- Candidates from each source, each bounded and index-backed, so a busy site never pushes
  -- the blogs and topics you follow out of reach.
  pool as (
    (select l.id from public.listed_posts l
      where l.author_id in (select id from followed) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select x.post_id from (
        select r.post_id, r.created_at from public.reactions r where r.user_id in (select id from followed)
        union all
        select c.post_id, c.created_at from public.comments c
          where c.author_id in (select id from followed) and c.deleted_at is null and c.moderation = 'visible'
        union all
        select rp.post_id, rp.created_at from public.reposts rp where rp.user_id in (select id from followed)
      ) x
      where x.created_at > now() - interval '21 days'
      order by x.created_at desc limit 300)
    union
    (select l.id from public.listed_posts l
      where l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.id in (select id from pool)
      and l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  signals as materialized (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.who as friend,
      friends.kind as friend_kind,
      -- Read before today: today's reading doesn't reshuffle the feed while you page through it.
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
          and v.viewed_on < current_date
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count,
        (array_agg(x.who order by x.rank, x.at desc))[1] as who,
        (array_agg(x.kind order by x.rank, x.at desc))[1] as kind
      from (
        select r.user_id as who, 'reacted' as kind, 1 as rank, r.created_at as at
          from public.reactions r where r.post_id = c.id
        union all
        select rp.user_id, 'reposted', 2, rp.created_at from public.reposts rp where rp.post_id = c.id
        union all
        select cm.author_id, 'commented', 3, cm.created_at from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
    ) friends
  ),
  scored as materialized (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(greatest(extract(epoch from (now() - s.live_at)), 0) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, least(row_number() over (partition by r.author_id order by r.raw desc) - 1, 30)) as final
    from scored r
  )
  select r.id,
    case
      when r.by_followed then 'following'
      when r.friend_count > 0 then 'friends'
      when r.topic_hits > 0 then 'topic'
      else 'popular'
    end,
    r.hit_topic,
    r.friend,
    r.friend_kind,
    r.final
  from ranked r
  -- Past the end of the list there is nothing more (rather than the last page again).
  where p_offset <= 500
  order by r.final desc, r.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.for_you_feed(int, int) from public, anon;
grant execute on function public.for_you_feed(int, int) to authenticated;

-- Who to follow: grouped counts over small sets instead of a scan per profile.
drop function public.suggested_blogs(int);
create function public.suggested_blogs(p_limit int default 5)
returns table (profile_id uuid, reason text, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  mutual as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    where f.follower_id in (select id from followed)
    group by f.followee_id
    order by n desc limit 200
  ),
  topical as (
    select l.author_id as id, count(*)::int as n
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '90 days'
    group by l.author_id
    order by n desc limit 200
  ),
  popular as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    group by f.followee_id
    order by n desc limit 200
  ),
  recent as (
    select l.author_id as id from public.listed_posts l
    where l.live_at > now() - interval '30 days'
    group by l.author_id
    order by max(l.live_at) desc limit 200
  ),
  candidates as (
    select id from mutual union select id from topical union select id from popular
    union select id from recent
  ),
  scored as (
    select c.id,
      coalesce((select n from mutual m where m.id = c.id), 0) as mutual,
      coalesce((select n from topical t where t.id = c.id), 0) as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
    join public.profiles p on p.id = c.id
    where c.id is distinct from (select id from me)
      and c.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not public.blocked_with_me(c.id)
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  where s.last_post is not null -- Only blogs with something to read (listed, so not suspended).
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

grant execute on function public.suggested_blogs(int) to anon, authenticated;

-- Read next: start from the posts sharing this one's topics and the author's own recent posts
-- (both index lookups), then rank that small set.
create function public.open_post_source(p_post uuid)
returns table (author_id uuid, topics text[])
language sql stable security definer set search_path = '' as $$
  select p.author_id,
    coalesce((select array_agg(pt.topic) from public.post_topics pt where pt.post_id = p.id), '{}')
  from public.posts p
  where p.id = p_post and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;

drop function public.related_posts(uuid, int);
create function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select * from public.open_post_source(p_post)
  ),
  pool as (
    (select pt.post_id from public.post_topics pt
      where pt.topic = any (coalesce((select topics from source), '{}'::text[])) and pt.post_id <> p_post
      group by pt.post_id
      order by count(*) desc
      limit 200)
    union
    (select l.id from public.listed_posts l
      where l.author_id = (select author_id from source) and l.id <> p_post
      order by l.live_at desc limit 50)
  ),
  candidates as (
    select l.id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic = any (coalesce((select topics from source), '{}'::text[])))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id in (select post_id from pool)
      and l.live_at > now() - interval '365 days'
      and not public.blocked_with_me(l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(greatest(extract(epoch from (now() - c.live_at)), 0) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

grant execute on function public.related_posts(uuid, int) to anon, authenticated;

-- Topic feeds: 'latest' is a plain newest-first list; 'top' ranks the last 90 days.
drop function public.topic_posts(text, text, int, int);
create function public.topic_posts(
  p_topic text,
  p_sort text default 'top',
  p_offset int default 0,
  p_limit int default 20
) returns table (post_id uuid, score float8)
language plpgsql stable security invoker as $$
begin
  if p_sort = 'latest' then
    return query
    select l.id, extract(epoch from l.live_at)::float8
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic = p_topic and not public.blocked_with_me(l.author_id)
    order by l.live_at desc, l.id desc
    offset least(greatest(p_offset, 0), 1000)
    limit least(greatest(p_limit, 1), 50);
    return;
  end if;
  return query
  with scored as materialized (
    select l.id, l.author_id,
      (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.3) as raw
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where pt.topic = p_topic and l.live_at > now() - interval '90 days'
      and not public.blocked_with_me(l.author_id)
  )
  select s.id,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 2 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
end;
$$;

grant execute on function public.topic_posts(text, text, int, int) to anon, authenticated;

drop function public.blocked_either_way(uuid, uuid);

-- The old two-person check stays for the database's own (definer) use only.
revoke execute on function public.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.open_post_source(uuid) from public;
grant execute on function public.open_post_source(uuid) to anon, authenticated;

-- Views are for reading. topic_stats in particular runs with its owner's rights (to count
-- private topic follows), so a write through it would bypass every check.
do $$
declare
  v record;
begin
  for v in select viewname from pg_views where schemaname = 'public' loop
    execute format('revoke insert, update, delete, truncate on public.%I from public, anon, authenticated', v.viewname);
  end loop;
end;
$$;

-- ================================================================================================
-- 20261015400000_review_fixes_2.sql
-- ================================================================================================

-- Second round of review fixes (verified against the first round's changes).


-- Publishing: at most N posts going live within a day of each other, scheduled ones included.
create or replace function public.guard_publishing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_account boolean;
  published int;
  daily int;
  goes_live timestamptz;
begin
  -- Only authors acting on their own posts (not moderators hiding them, not the system).
  if public.is_service_role() or new.status = 'draft'
     or new.author_id is distinct from (select auth.uid()) then
    return new;
  end if;
  if public.is_suspended(new.author_id) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft'
     and not (new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at) then
    return new; -- Already out (or queued): an edit, not a new post.
  end if;
  goes_live := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  select created_at > now() - interval '1 day' into new_account from public.profiles where id = new.author_id;
  select count(*) into published from public.posts
  where author_id = new.author_id and id <> new.id and status <> 'draft'
    and published_at between goes_live - interval '1 day' and goes_live + interval '1 day';
  daily := 20;
  if new_account then
    daily := 3;
  end if;
  if published >= daily then
    raise exception 'Too many posts today' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  return new;
end;
$$;

-- Moderators open posts that have gone out: never drafts, never posts still queued.
create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.post_is_open(p) or p.author_id = (select auth.uid())
         or (public.is_moderator() and p.status <> 'draft' and p.published_at <= now()));
$$;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.post_is_open(p) or p.author_id = (select auth.uid())
           or (public.is_moderator() and p.status <> 'draft' and p.published_at <= now()))
  );
$$;

create or replace function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  -- A moderated comment's text stays in the log for moderators.
  if c.moderation = 'visible' then
    perform public.forget_comment_text(c.id);
  end if;
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

create or replace function public.auto_hide_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reporters int;
  author uuid;
  changed_at timestamptz;
begin
  if new.target_type = 'post'
     and new.target_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select p.author_id into author from public.posts p where p.id = new.target_id::uuid;
  elsif new.target_type = 'comment' and new.target_id ~ '^[1-9][0-9]{0,17}$' then
    select c.author_id into author from public.comments c where c.id = new.target_id::bigint;
  else
    return new;
  end if;
  if author is null or exists (select 1 from public.moderators m where m.user_id = author) then
    return new;
  end if;
  -- Defer to a moderator's recent call, unless the thing was edited after it.
  if new.target_type = 'post' then
    select coalesce(p.edited_at, p.published_at) into changed_at from public.posts p
    where p.id = new.target_id::uuid;
  else
    select c.updated_at into changed_at from public.comments c where c.id = new.target_id::bigint;
  end if;
  if exists (
    select 1 from public.moderation_actions a
    where a.target_type = new.target_type and a.target_id = new.target_id
      and a.moderator_id is not null and a.created_at > now() - interval '30 days'
      and a.created_at > coalesce(changed_at, '-infinity'::timestamptz)
  ) then
    return new;
  end if;
  select count(distinct r.reporter_id) into reporters
  from public.reports r
  join public.profiles p on p.id = r.reporter_id
  where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    and p.created_at < now() - interval '2 days'
    and not public.is_suspended(r.reporter_id)
    and not exists (
      select 1 from public.blocks b where b.blocker_id = author and b.blocked_id = r.reporter_id
    );
  if reporters < 3 then
    return new;
  end if;

  if new.target_type = 'post' then
    update public.posts set moderation = 'pending'
    where id = new.target_id::uuid and moderation = 'visible';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, reason)
      values ('auto_hide', 'post', new.target_id, 'Reported by several readers');
      perform public.notify_moderation(author, 'post_pending', new.target_id::uuid, null, '');
    end if;
  elsif exists (
    select 1 from public.comments c
    where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
  ) then
    perform public.take_down_comment(new.target_id::bigint, 'pending', null, 'auto_hide',
                                     'Reported by several readers');
    perform public.notify_moderation(author, 'comment_pending',
      (select post_id from public.comments where id = new.target_id::bigint), new.target_id::bigint, '');
  end if;
  return new;
end;
$$;

-- Read next: the topic pool is the last year's listed posts, best matches and newest first.
create or replace function public.related_posts(p_post uuid, p_limit int default 3)
returns table (post_id uuid, score float8)
language sql stable security invoker as $$
  with source as (
    select * from public.open_post_source(p_post)
  ),
  pool as (
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic = any (coalesce((select topics from source), '{}'::text[])) and pt.post_id <> p_post
        and l.live_at > now() - interval '365 days'
      group by pt.post_id
      order by count(*) desc, max(l.live_at) desc
      limit 200)
    union
    (select l.id from public.listed_posts l
      where l.author_id = (select author_id from source) and l.id <> p_post
      order by l.live_at desc limit 50)
  ),
  candidates as (
    select l.id, l.live_at, l.view_count,
      (select count(*) from public.post_topics pt
        where pt.post_id = l.id and pt.topic = any (coalesce((select topics from source), '{}'::text[])))::int as shared,
      l.author_id = (select author_id from source) as same_author
    from public.listed_posts l
    where l.id in (select post_id from pool)
      and l.live_at > now() - interval '365 days'
      and not public.blocked_with_me(l.author_id)
  )
  select c.id,
    (2.0 * c.shared + case when c.same_author then 1.5 else 0 end)
      * (1 + 0.2 * ln(1 + c.view_count))
      / power(greatest(extract(epoch from (now() - c.live_at)), 0) / 86400 + 7, 0.3)
  from candidates c
  where c.shared > 0 or c.same_author
  order by 2 desc, c.id
  limit least(greatest(p_limit, 1), 12);
$$;

-- For you: suspended people don't vouch for posts.
create or replace function public.for_you_feed(p_offset int default 0, p_limit int default 20)
returns table (
  post_id uuid,
  reason text,
  reason_topic text,
  reason_user uuid,
  reason_kind text,
  score float8
)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  -- Candidates from each source, each bounded and index-backed, so a busy site never pushes
  -- the blogs and topics you follow out of reach.
  pool as (
    (select l.id from public.listed_posts l
      where l.author_id in (select id from followed) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select pt.post_id from public.post_topics pt
      join public.listed_posts l on l.id = pt.post_id
      where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
    union
    (select x.post_id from (
        select r.post_id, r.created_at, r.user_id as who from public.reactions r
          where r.user_id in (select id from followed)
        union all
        select c.post_id, c.created_at, c.author_id from public.comments c
          where c.author_id in (select id from followed) and c.deleted_at is null and c.moderation = 'visible'
        union all
        select rp.post_id, rp.created_at, rp.user_id from public.reposts rp
          where rp.user_id in (select id from followed)
      ) x
      where x.created_at > now() - interval '21 days' and not public.is_suspended(x.who)
      order by x.created_at desc limit 300)
    union
    (select l.id from public.listed_posts l
      where l.live_at > now() - interval '21 days'
      order by l.live_at desc limit 300)
  ),
  candidates as (
    select l.id, l.author_id, l.live_at, l.view_count, l.word_count
    from public.listed_posts l
    where l.id in (select id from pool)
      and l.live_at > now() - interval '21 days'
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  signals as materialized (
    select c.*, e.reactors, e.commenters, e.reposters,
      exists (select 1 from followed f where f.id = c.author_id) as by_followed,
      (select count(*) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics))::int as topic_hits,
      (select min(pt.topic) from public.post_topics pt
        where pt.post_id = c.id and pt.topic in (select topic from my_topics)) as hit_topic,
      friends.count as friend_count,
      friends.who as friend,
      friends.kind as friend_kind,
      -- Read before today: today's reading doesn't reshuffle the feed while you page through it.
      exists (
        select 1 from public.post_view_events v
        where v.post_id = c.id and v.viewer = 'u:' || (select id from me)::text
          and v.viewed_on < current_date
      ) as seen
    from candidates c
    cross join lateral public.post_engagement(c.id, c.author_id) e
    cross join lateral (
      select count(distinct x.who)::int as count,
        (array_agg(x.who order by x.rank, x.at desc))[1] as who,
        (array_agg(x.kind order by x.rank, x.at desc))[1] as kind
      from (
        select r.user_id as who, 'reacted' as kind, 1 as rank, r.created_at as at
          from public.reactions r where r.post_id = c.id
        union all
        select rp.user_id, 'reposted', 2, rp.created_at from public.reposts rp where rp.post_id = c.id
        union all
        select cm.author_id, 'commented', 3, cm.created_at from public.comments cm
          where cm.post_id = c.id and cm.deleted_at is null and cm.moderation = 'visible'
      ) x
      where x.who in (select id from followed) and x.who <> c.author_id
        and not public.is_suspended(x.who)
    ) friends
  ),
  scored as materialized (
    select s.*,
      (1 + 3.0 * s.by_followed::int + 1.5 * least(s.topic_hits, 2) + 1.0 * least(s.friend_count, 3))
      * (1 + 0.5 * ln(1 + s.view_count) + s.reactors + 2 * s.commenters + 3 * s.reposters)
      / power(greatest(extract(epoch from (now() - s.live_at)), 0) / 3600 + 4, 1.2)
      * case when s.seen then 0.25 else 1 end
      * case when s.word_count < 40 then 0.5 else 1 end as raw
    from signals s
  ),
  ranked as (
    select r.*,
      r.raw * power(0.6, least(row_number() over (partition by r.author_id order by r.raw desc) - 1, 30)) as final
    from scored r
  )
  select r.id,
    case
      when r.by_followed then 'following'
      when r.friend_count > 0 then 'friends'
      when r.topic_hits > 0 then 'topic'
      else 'popular'
    end,
    r.hit_topic,
    r.friend,
    r.friend_kind,
    r.final
  from ranked r
  -- Past the end of the list there is nothing more (rather than the last page again).
  where p_offset <= 500
  order by r.final desc, r.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 50);
$$;

-- Deleting a suspended account also holds its handle until the suspension would have ended.
create table public.retired_handles (
  handle public.citext primary key,
  until timestamptz
);
alter table public.retired_handles enable row level security; -- The database's own checks only.

create or replace function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.suspensions;
  email text;
begin
  select * into s from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if found then
    select u.email into email from auth.users u where u.id = p_user;
    if email is not null then
      insert into public.suspended_signups (email_hash, until)
      values (encode(sha256(convert_to(lower(email), 'UTF8')), 'hex'), s.until)
      on conflict (email_hash) do update set until = excluded.until;
    end if;
    insert into public.retired_handles (handle, until)
    select p.handle, s.until from public.profiles p where p.id = p_user
    on conflict (handle) do update set until = excluded.until;
  end if;
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

-- Retired handles can't be taken.
create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  if public.is_placeholder_handle(new.handle) or public.is_reserved_handle(new.handle)
     or exists (select 1 from public.retired_handles r
                where r.handle = new.handle and (r.until is null or r.until > now())) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many. Leaving the
  -- placeholder doesn't count.
  if not public.is_placeholder_handle(old.handle)
     and (select count(*) from public.handle_history
          where profile_id = new.id and changed_at > now() - interval '30 days'
            and not public.is_placeholder_handle(handle)) >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

create or replace function public.handle_status(p_handle text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_handle !~ '^[a-z0-9_-]{3,32}$' then 'invalid'
    when public.is_placeholder_handle(p_handle) or public.is_reserved_handle(p_handle) then 'reserved'
    when exists (select 1 from public.retired_handles r
                 where r.handle = p_handle::public.citext and (r.until is null or r.until > now())) then 'reserved'
    when exists (
      select 1 from public.profiles
      where handle = p_handle::public.citext and id <> (select auth.uid())
    ) then 'taken'
    when exists (
      select 1 from public.handle_history h
      where h.handle = p_handle::public.citext and h.profile_id <> (select auth.uid())
        and h.changed_at > now() - public.handle_hold()
    ) then 'held'
    else 'available'
  end;
$$;

-- People always see their own reposts, so they can undo them (even while suspended).
create policy "users see their own reposts" on public.reposts for select
  using ((select auth.uid()) = user_id);

-- ================================================================================================
-- 20261016000000_least_privilege.sql
-- ================================================================================================

-- Least privilege for the client roles. Row-level security already decides which rows anyone
-- sees or changes; these grants make sure nothing reaches past it. supabase/tests/database
-- pins the result, so any widening has to be deliberate.

do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
  loop
    -- Truncate skips row-level security; triggers and references are never a client's business.
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.relname);
    -- Signed-out visitors only ever read.
    execute format('revoke insert, update, delete on public.%I from anon', t.relname);
  end loop;
end;
$$;

-- Tables only the database itself (or the service role) touches.
revoke all on public.moderators, public.suspended_signups, public.retired_handles
  from anon, authenticated;
revoke insert, update, delete on public.moderation_actions, public.suspensions,
  public.post_view_events, public.handle_history, public.topics, public.post_topics
  from authenticated;

-- Private to signed-in people (their own rows, by policy); never needed signed out.
revoke select on public.moderation_actions, public.post_drafts, public.notifications,
  public.reports, public.post_view_events from anon;

-- Writes no policy allows anyway.
revoke delete on public.profiles from authenticated;
revoke update on public.blocks, public.comment_likes, public.post_sections from authenticated;

-- Functions that only make sense signed in.
revoke execute on function public.delete_comment(bigint) from anon, public;
revoke execute on function public.handle_status(text) from anon, public;
revoke execute on function public.require_moderator() from anon, public;
revoke execute on function public.set_post_sections(uuid, uuid[]) from anon, public;
revoke execute on function public.following_feed(timestamptz, text, int) from anon, public;
revoke execute on function public.following_posts(timestamptz, uuid, int) from anon, public;
grant execute on function public.delete_comment(bigint) to authenticated;
grant execute on function public.handle_status(text) to authenticated;
grant execute on function public.set_post_sections(uuid, uuid[]) to authenticated;
grant execute on function public.following_feed(timestamptz, text, int) to authenticated;
grant execute on function public.following_posts(timestamptz, uuid, int) to authenticated;

-- New tables and functions start closed: a migration grants what it needs, on purpose.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, public;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- ================================================================================================
-- 20261016100000_hidden_post_links.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261016200000_closed_by_default.sql
-- ================================================================================================

-- "New functions are callable by everyone" is a global default in Postgres, which a per-schema
-- rule (20261016000000_least_privilege.sql) can't take away. Revoke it globally, and close the
-- one function created since.
alter default privileges for role postgres revoke execute on functions from public;
revoke execute on function public.request_post_link() from public, anon, authenticated;

-- ================================================================================================
-- 20261016300000_search_blocks.sql
-- ================================================================================================

-- Search hides blocks in both directions, like every other list (it only hid people you blocked).
create or replace function public.search_posts(
  p_query text,
  p_offset int default 0,
  p_limit int default 20
) returns setof public.listed_posts
language sql stable security invoker as $$
  select l.*
  from public.listed_posts l
  where l.search_vector @@ to_tsquery('simple', p_query)
    and not public.blocked_with_me(l.author_id)
  order by ts_rank(l.search_vector, to_tsquery('simple', p_query)) desc, l.live_at desc, l.id desc
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

-- ================================================================================================
-- 20261017000000_web_push.sql
-- ================================================================================================

-- Web Push: people's devices, which kinds of notification they want pushed, and an outbox the
-- sender (src/features/push/dispatch.ts) drains.

-- Devices -----------------------------------------------------------------------------------------

-- Browsers' push services. Endpoints anywhere else are refused, so the server can never be
-- pointed at an arbitrary address (it POSTs to every endpoint it sends to).
create function public.is_push_service(p_endpoint text) returns boolean
language sql immutable set search_path = '' as $$
  select p_endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/';
$$;

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index push_subscriptions_by_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "people see their devices" on public.push_subscriptions for select
  using ((select auth.uid()) = user_id);
create policy "people remove their devices" on public.push_subscriptions for delete
  using ((select auth.uid()) = user_id);
grant select, delete on public.push_subscriptions to authenticated;

-- A device signs up for the signed-in person. A device that belonged to another account (a
-- shared browser) moves to this one. At most 20 devices each; the oldest drop off.
create function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.is_push_service(p_endpoint) then
    raise exception 'Not a browser push service' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (me, p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent, ''), 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
  delete from public.push_subscriptions
  where id in (
    select id from public.push_subscriptions where user_id = me
    order by created_at desc, id desc offset 20
  );
end;
$$;

grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- What to push --------------------------------------------------------------------------------------

-- Reactions and likes are off by default (they're many and small); moderation notices always go.
alter table public.profiles add column push_kinds text[] not null
  default array['comment', 'reply', 'mention', 'follow', 'repost', 'new_post']
  check (push_kinds <@ array['comment', 'reply', 'mention', 'follow', 'repost', 'new_post', 'reaction', 'comment_like']);
grant update (push_kinds) on public.profiles to authenticated;

-- The outbox ---------------------------------------------------------------------------------------

-- When a notification was handed to the sender (null: not yet). Nothing from before goes out.
alter table public.notifications add column pushed_at timestamptz;
update public.notifications set pushed_at = now();
create index notifications_unpushed on public.notifications (visible_at, id) where pushed_at is null;

-- The sender takes what's due, once: concurrent senders never get the same notification.
create function public.claim_push_batch(p_limit int default 100)
returns table (
  id bigint,
  recipient_id uuid,
  actor_id uuid,
  kind text,
  post_id uuid,
  comment_id bigint,
  emoji text,
  data jsonb,
  read_at timestamptz,
  visible_at timestamptz
)
language sql security definer set search_path = '' as $$
  with due as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.visible_at <= now()
    order by n.visible_at, n.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  )
  update public.notifications n set pushed_at = now()
  from due
  where n.id = due.id
  returning n.id, n.recipient_id, n.actor_id, n.kind, n.post_id, n.comment_id, n.emoji, n.data,
    n.read_at, n.visible_at;
$$;

revoke execute on function public.claim_push_batch(int) from public, anon, authenticated;
grant execute on function public.claim_push_batch(int) to service_role;

-- ================================================================================================
-- 20261018000000_settings_email_stats.sql
-- ================================================================================================

-- Private account settings (interface language, email preferences), emails about new posts and
-- weekly digests, and statistics for writers.

-- Private settings ---------------------------------------------------------------------------------

-- Profiles are public; these aren't. One row per account, readable and writable by its owner only.
create table public.account_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- Interface and email language; null until the person picks one (or signs up).
  locale text check (locale in ('en', 'ru', 'de', 'fr', 'it', 'es')),
  -- Email me when a blog I follow publishes (each blog can be muted on its own).
  email_new_posts boolean not null default true,
  -- The weekly digest: new posts from blogs I follow, and what's trending on Quire.
  digest_following boolean not null default false,
  digest_trending boolean not null default false,
  -- When the next digest is due (set by the database).
  digest_next_at timestamptz
);

alter table public.account_settings enable row level security;
create policy "people see their settings" on public.account_settings for select
  using ((select auth.uid()) = user_id);
create policy "people change their settings" on public.account_settings for update
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select on public.account_settings to authenticated;
grant update (locale, email_new_posts, digest_following, digest_trending)
  on public.account_settings to authenticated;

-- Digests go out on Monday mornings (08:00 UTC).
create function public.next_digest_at(p_after timestamptz default now()) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('week', p_after at time zone 'utc') + interval '7 days 8 hours') at time zone 'utc';
$$;

-- Runs as the database: people can't call next_digest_at themselves (nor need to).
create function public.schedule_digest() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wants boolean := new.digest_following or new.digest_trending;
  wanted boolean := false;
begin
  if tg_op = 'UPDATE' then
    wanted := old.digest_following or old.digest_trending;
  end if;
  if not wants then
    new.digest_next_at := null;
  elsif not wanted or new.digest_next_at is null then
    new.digest_next_at := public.next_digest_at();
  end if;
  return new;
end;
$$;

create trigger account_settings_schedule_digest before insert or update on public.account_settings
  for each row execute function public.schedule_digest();

-- Every account gets its row. Accounts that existed before email notifications never agreed to
-- them, so theirs start off; new accounts start with new-post emails on.
insert into public.account_settings (user_id, email_new_posts)
select id, false from public.profiles
on conflict do nothing;

create function public.create_account_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.account_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger profiles_create_settings after insert on public.profiles
  for each row execute function public.create_account_settings();

-- Blogs someone follows but doesn't want emails from. Private to them.
create table public.email_muted_blogs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, author_id)
);

alter table public.email_muted_blogs enable row level security;
create policy "people see their muted blogs" on public.email_muted_blogs for select
  using ((select auth.uid()) = user_id);
create policy "people mute blogs" on public.email_muted_blogs for insert
  with check ((select auth.uid()) = user_id);
create policy "people unmute blogs" on public.email_muted_blogs for delete
  using ((select auth.uid()) = user_id);
grant select, delete on public.email_muted_blogs to authenticated;
grant insert (user_id, author_id) on public.email_muted_blogs to authenticated;

-- New-post emails ----------------------------------------------------------------------------------

-- The outbox: one row per follower per post, due when the post goes live. Only the server reads it.
create table public.post_email_queue (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  post_id uuid not null references public.posts (id) on delete cascade,
  send_after timestamptz not null,
  sent_at timestamptz,
  -- Claimed rows that actually went out (for the daily cap).
  delivered boolean not null default false,
  unique (recipient_id, post_id)
);

create index post_email_queue_due on public.post_email_queue (send_after, id) where sent_at is null;
create index post_email_queue_sent on public.post_email_queue (recipient_id, sent_at) where sent_at is not null;
alter table public.post_email_queue enable row level security;
-- No policies and no grants: the service role only.

-- Announcing a post now also queues its emails, and withdrawing or moving a scheduled post moves
-- them too.
create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status in ('draft', 'hidden') then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id);
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not exists (
      select 1 from public.email_muted_blogs m
      where m.user_id = f.follower_id and m.author_id = new.author_id
    )
    and not public.is_blocked(f.follower_id, new.author_id)
  on conflict do nothing;
  new.announced_at := now();
  return new;
end;
$$;

-- What's due, once (concurrent senders never get the same row). Everything is checked again at
-- sending time: the post is still public, the reader still follows and still wants the email,
-- nobody blocked anybody since, and nobody gets more than ten of these a day (the rest wait for
-- the digest). Rows that fail the checks are claimed too, and come back with deliver = false.
create function public.claim_post_emails(p_limit int default 100)
returns table (
  id bigint,
  deliver boolean,
  email text,
  locale text,
  recipient_id uuid,
  post_id uuid,
  post_title text,
  post_slug text,
  post_excerpt text,
  author_id uuid,
  author_handle text,
  author_name text
)
language sql security definer set search_path = '' as $$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name, u.email::text as email, s.locale,
      c.send_after > now() - interval '2 days'
        and public.post_is_listed(p)
        and s.email_new_posts
        and u.email is not null
        and not public.is_suspended(c.recipient_id)
        and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
        and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
        and not public.is_blocked(c.recipient_id, p.author_id)
        and not public.is_blocked(p.author_id, c.recipient_id) as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    join public.account_settings s on s.user_id = c.recipient_id
    join auth.users u on u.id = c.recipient_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.recipient_id = k.recipient_id and e.delivered
          and e.sent_at > now() - interval '1 day') as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id, r.author_handle,
    nullif(r.display_name, '')
  from ranked r;
$$;

create function public.mark_post_emails_delivered(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.post_email_queue set delivered = true where id = any (p_ids);
$$;

revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
revoke execute on function public.mark_post_emails_delivered(bigint[]) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;
grant execute on function public.mark_post_emails_delivered(bigint[]) to service_role;

-- Weekly digests ------------------------------------------------------------------------------------

-- Accounts whose digest is due, once each, with the next one scheduled a week on.
create function public.claim_digests(p_limit int default 50)
returns table (
  user_id uuid,
  email text,
  locale text,
  following boolean,
  trending boolean,
  since timestamptz
)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.digest_next_at from public.account_settings s
    where s.digest_next_at <= now() and (s.digest_following or s.digest_trending)
    order by s.digest_next_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ),
  claimed as (
    update public.account_settings s set digest_next_at = public.next_digest_at(now())
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, s.digest_following, s.digest_trending, due.digest_next_at
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'), c.digest_following, c.digest_trending,
    greatest(c.digest_next_at - interval '7 days', now() - interval '14 days')
  from claimed c
  join auth.users u on u.id = c.user_id
  where u.email is not null and not public.is_suspended(c.user_id);
$$;

-- What goes in someone's digest: new posts from blogs they follow (up to ten), and the week's
-- trending posts they haven't seen there (up to five). Nothing from blogs they stopped emails
-- from, from anyone they blocked or who blocked them, and nothing of their own.
create function public.digest_posts(p_user uuid, p_since timestamptz, p_following boolean, p_trending boolean)
returns table (
  section text,
  post_id uuid,
  title text,
  slug text,
  excerpt text,
  author_handle text,
  author_name text,
  live_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with followed as (
    select l.id, l.title, l.slug, l.excerpt, l.author_id, l.live_at
    from public.listed_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = p_user
    where p_following and l.live_at >= p_since
      and not exists (
        select 1 from public.email_muted_blogs m where m.user_id = p_user and m.author_id = l.author_id
      )
      and not public.is_blocked(p_user, l.author_id)
      and not public.is_blocked(l.author_id, p_user)
    order by l.view_count desc, l.live_at desc
    limit 10
  ),
  trending as (
    select t.id, t.title, t.slug, t.excerpt, t.author_id, t.live_at
    from public.trending_posts t
    where p_trending and t.live_at >= now() - interval '7 days'
      and t.author_id <> p_user
      and t.id not in (select id from followed)
      and not exists (
        select 1 from public.email_muted_blogs m where m.user_id = p_user and m.author_id = t.author_id
      )
      and not public.is_blocked(p_user, t.author_id)
      and not public.is_blocked(t.author_id, p_user)
    order by t.score desc
    limit 5
  )
  select x.section, x.id, x.title, x.slug, x.excerpt, a.handle::text, nullif(a.display_name, ''), x.live_at
  from (
    select 'following' as section, f.*, 0 as part from followed f
    union all
    select 'trending', t.*, 1 from trending t
  ) x
  join public.profiles a on a.id = x.author_id
  order by x.part, x.live_at desc;
$$;

revoke execute on function public.claim_digests(int) from public, anon, authenticated;
revoke execute on function public.digest_posts(uuid, timestamptz, boolean, boolean) from public, anon, authenticated;
grant execute on function public.claim_digests(int) to service_role;
grant execute on function public.digest_posts(uuid, timestamptz, boolean, boolean) to service_role;

-- Statistics for writers -----------------------------------------------------------------------------

-- The signed-in writer's numbers over the last p_days days (7 to 365), with the period before for
-- comparison. Views are distinct readers per post per day; engagement counts other people only.
create function public.writer_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  since date := current_date - (span - 1);
  before date := current_date - (2 * span - 1);
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', span,
    'views', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= since),
    'views_before', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= before and v.viewed_on < since),
    'followers', (select count(*) from public.follows where followee_id = me),
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before and created_at < since),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'views', coalesce(v.n, 0), 'followers', coalesce(f.n, 0)) order by g.day)
      from generate_series(since, current_date, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select created_at::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since group by 1
      ) f on f.day = g.day::date
    ),
    'posts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.views desc, t.total_views desc)
      from (
        select p.id, p.title, p.slug, p.published_at as live_at, p.view_count as total_views,
          (select count(*) from public.post_view_events v where v.post_id = p.id and v.viewed_on >= since) as views,
          (select count(*) from public.reactions r where r.post_id = p.id and r.user_id <> me) as reactions,
          (select count(*) from public.comments c where c.post_id = p.id and c.author_id <> me and c.deleted_at is null) as comments,
          (select count(*) from public.reposts rp where rp.post_id = p.id and rp.user_id <> me) as reposts
        from public.posts p
        where p.author_id = me and p.published_at is not null and p.status <> 'draft'
        order by views desc, p.view_count desc
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.writer_stats(int) to authenticated;

-- ================================================================================================
-- 20261019000000_topics_feed.sql
-- ================================================================================================

-- The Topics feed: one feed of posts from every topic the signed-in reader follows, ranked the
-- way a single topic's "Top" is (engagement and freshness, no one author dominating).

create function public.topics_feed(p_offset int default 0, p_limit int default 20)
returns table (post_id uuid, topic text, score float8)
language sql stable security invoker as $$
  with mine as (
    select tf.topic, t.position
    from public.topic_follows tf
    join public.topics t on t.slug = tf.topic
    where tf.user_id = (select auth.uid())
  ),
  -- A post in several followed topics is listed once, under the first of them.
  tagged as (
    select distinct on (pt.post_id) pt.post_id, pt.topic
    from public.post_topics pt
    join mine on mine.topic = pt.topic
    order by pt.post_id, mine.position
  ),
  scored as materialized (
    select l.id, l.author_id, tg.topic,
      (1 + ln(1 + l.view_count) + 2 * e.reactors + 4 * e.commenters + 5 * e.reposters)
        / power(greatest(extract(epoch from (now() - l.live_at)), 0) / 3600 + 2, 1.3) as raw
    from tagged tg
    join public.listed_posts l on l.id = tg.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '90 days'
      and l.author_id is distinct from (select auth.uid())
      and not public.blocked_with_me(l.author_id)
  )
  select s.id, s.topic,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 3 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

grant execute on function public.topics_feed(int, int) to authenticated;

-- ================================================================================================
-- 20261019100000_drop_for_you.sql
-- ================================================================================================

-- The For you feed is gone from the app (Following, Topics and Trending remain).
drop function public.for_you_feed(int, int);

-- ================================================================================================
-- 20261020000000_subscribers_sources_sharing.sql
-- ================================================================================================

-- Email subscribers without accounts, retries for the email outbox, where readers come from,
-- drafts shared by link, and a daily email about replies.

-- Email subscribers -------------------------------------------------------------------------------

-- People who follow a blog by email alone. The server owns these rows (no client grants):
-- subscribing, confirming and unsubscribing all go through signed links.
create table public.email_subscribers (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  email citext not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  locale text not null default 'en' check (locale in ('en', 'ru', 'de', 'fr', 'it', 'es')),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (author_id, email)
);

create index email_subscribers_by_author on public.email_subscribers (author_id) where confirmed_at is not null;
alter table public.email_subscribers enable row level security;

-- Writers see how many people subscribed by email (never who).
create function public.email_subscriber_count(p_author uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.email_subscribers
  where author_id = p_author and confirmed_at is not null and p_author = (select auth.uid());
$$;
grant execute on function public.email_subscriber_count(uuid) to authenticated;

-- The outbox now also addresses subscribers, and remembers failed attempts.
alter table public.post_email_queue
  alter column recipient_id drop not null,
  add column subscriber_id uuid references public.email_subscribers (id) on delete cascade,
  add column attempts int not null default 0,
  add constraint post_email_queue_one_addressee check ((recipient_id is null) <> (subscriber_id is null));
create unique index post_email_queue_subscriber_post on public.post_email_queue (subscriber_id, post_id)
  where subscriber_id is not null;

-- Announcing a post queues emails for confirmed subscribers too.
create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status in ('draft', 'hidden') then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id);
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not exists (
      select 1 from public.email_muted_blogs m
      where m.user_id = f.follower_id and m.author_id = new.author_id
    )
    and not public.is_blocked(f.follower_id, new.author_id)
  on conflict do nothing;
  insert into public.post_email_queue (subscriber_id, post_id, send_after)
  select es.id, new.id, goes_live_at
  from public.email_subscribers es
  where es.author_id = new.author_id and es.confirmed_at is not null
  on conflict do nothing;
  new.announced_at := now();
  return new;
end;
$$;

-- Claiming covers both kinds of addressee. Subscribers get the same checks that make sense for
-- them (still confirmed, post still public, not stale, at most ten a day).
drop function public.claim_post_emails(int);
create function public.claim_post_emails(p_limit int default 100)
returns table (
  id bigint,
  deliver boolean,
  email text,
  locale text,
  recipient_id uuid,
  subscriber_id uuid,
  post_id uuid,
  post_title text,
  post_slug text,
  post_excerpt text,
  author_id uuid,
  author_handle text,
  author_name text
)
language sql security definer set search_path = '' as $$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.subscriber_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name,
      coalesce(u.email::text, es.email::text) as email,
      coalesce(s.locale, es.locale) as locale,
      c.send_after > now() - interval '2 days'
        and public.post_is_listed(p)
        and case
          when c.recipient_id is not null then
            s.email_new_posts
            and u.email is not null
            and not public.is_suspended(c.recipient_id)
            and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
            and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
            and not public.is_blocked(c.recipient_id, p.author_id)
            and not public.is_blocked(p.author_id, c.recipient_id)
          else es.confirmed_at is not null
        end as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
    left join public.email_subscribers es on es.id = c.subscriber_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.subscriber_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.delivered and e.sent_at > now() - interval '1 day'
          and e.recipient_id is not distinct from k.recipient_id
          and e.subscriber_id is not distinct from k.subscriber_id) as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.subscriber_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id,
    r.author_handle, nullif(r.display_name, '')
  from ranked r;
$$;
revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;

-- A send that failed goes back in the queue, later each time: 10, 20, 40, 80 minutes, then
-- a fifth and last try. Digests that failed come back in half an hour.
create function public.release_post_emails(p_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  update public.post_email_queue
  set sent_at = null, attempts = attempts + 1,
      send_after = now() + interval '10 minutes' * power(2, attempts)
  where id = any (p_ids) and attempts < 4;
$$;
create function public.retry_digests(p_users uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.account_settings set digest_next_at = now() + interval '30 minutes'
  where user_id = any (p_users);
$$;
revoke execute on function public.release_post_emails(bigint[]) from public, anon, authenticated;
revoke execute on function public.retry_digests(uuid[]) from public, anon, authenticated;
grant execute on function public.release_post_emails(bigint[]) to service_role;
grant execute on function public.retry_digests(uuid[]) to service_role;

-- Where readers come from ---------------------------------------------------------------------------

-- Set by the server from the Referer and a `from` parameter in Quire's own links.
alter table public.post_view_events add column source text not null default 'direct'
  check (source in ('direct', 'quire', 'search', 'social', 'email', 'link'));

drop function public.record_view(uuid, text);
create function public.record_view(p_post_id uuid, p_viewer text, p_source text default 'direct') returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_open(p)
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_view(uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text, text) to service_role;

-- Stats gain the breakdown by source.
create or replace function public.writer_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  since date := current_date - (span - 1);
  before date := current_date - (2 * span - 1);
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', span,
    'views', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= since),
    'views_before', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= before and v.viewed_on < since),
    'followers', (select count(*) from public.follows where followee_id = me),
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before and created_at < since),
    'subscribers', (select count(*) from public.email_subscribers where author_id = me and confirmed_at is not null),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since),
    'sources', coalesce((
      select jsonb_object_agg(x.source, x.n)
      from (
        select v.source, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since
        group by v.source
      ) x
    ), '{}'::jsonb),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'views', coalesce(v.n, 0), 'followers', coalesce(f.n, 0)) order by g.day)
      from generate_series(since, current_date, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select created_at::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since group by 1
      ) f on f.day = g.day::date
    ),
    'posts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.views desc, t.total_views desc)
      from (
        select p.id, p.title, p.slug, p.published_at as live_at, p.view_count as total_views,
          (select count(*) from public.post_view_events v where v.post_id = p.id and v.viewed_on >= since) as views,
          (select count(*) from public.reactions r where r.post_id = p.id and r.user_id <> me) as reactions,
          (select count(*) from public.comments c where c.post_id = p.id and c.author_id <> me and c.deleted_at is null) as comments,
          (select count(*) from public.reposts rp where rp.post_id = p.id and rp.user_id <> me) as reposts
        from public.posts p
        where p.author_id = me and p.published_at is not null and p.status <> 'draft'
        order by views desc, p.view_count desc
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

-- Drafts shared by link ------------------------------------------------------------------------------

-- A long random key the author hands out; anyone with it can read the preview. Null: not shared.
alter table public.posts add column share_key text check (share_key ~ '^[A-Za-z0-9_-]{22,64}$');
grant update (share_key) on public.posts to authenticated;

-- Replies by email -----------------------------------------------------------------------------------

-- A daily email about replies, comments and mentions that weren't read in the app. Accounts from
-- before never agreed to it, so theirs start off.
alter table public.account_settings
  add column email_activity boolean not null default false,
  add column activity_emailed_at timestamptz;
alter table public.account_settings alter column email_activity set default true;
grant update (email_activity) on public.account_settings to authenticated;

-- People due an activity email: they want one, haven't had one for a day, and have unread
-- replies at least a quarter of an hour old (someone reading along in the app isn't emailed).
-- Each person is claimed once, with everything unread since their last one.
create function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where s.email_activity and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and n.kind in ('comment', 'reply', 'mention')
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and n.kind in ('comment', 'reply', 'mention')
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.post_is_open(p))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;
revoke execute on function public.claim_activity_emails(int) from public, anon, authenticated;
grant execute on function public.claim_activity_emails(int) to service_role;

-- ================================================================================================
-- 20261021000000_saved_grouped_replies.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261022000000_notification_table.sql
-- ================================================================================================

-- Notification settings as a table: what happened, by email and by push. Mentions get their own
-- email switch (they shared one with comments and replies); both still arrive in the one daily
-- email about things not seen in the app.

alter table public.account_settings add column email_mentions boolean not null default true;
-- Existing accounts keep what they had.
update public.account_settings set email_mentions = email_activity;
grant update (email_mentions) on public.account_settings to authenticated;

create or replace function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and ((s.email_activity and n.kind in ('comment', 'reply'))
            or (s.email_mentions and n.kind = 'mention'))
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since, due.email_activity,
      due.email_mentions
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and ((c.email_activity and n.kind in ('comment', 'reply'))
         or (c.email_mentions and n.kind = 'mention'))
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.post_is_open(p))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;

-- ================================================================================================
-- 20261023000000_photo_posts.sql
-- ================================================================================================

-- Photo posts: the same posts, with photos as the content and words under them. Comments,
-- reactions, topics, feeds, email, RSS and export work as for any post.

alter table public.posts
  add column format text not null default 'text' check (format in ('text', 'photo'));
-- Chosen when the post is started ("New photo post"), never changed afterwards.
grant insert (format) on public.posts to authenticated;

-- A photo post goes out only with a title and at least one photo. (Text posts need a title too;
-- the app checks that.)
alter table public.posts add constraint photo_posts_have_a_title_and_photos check (
  format = 'text'
  or status = 'draft'
  or (btrim(title) <> '' and jsonb_path_exists(content, 'strict $.** ? (@.type == "image")'))
);

-- What a card needs to show a post's photos: its format, how many photos, and the first one's
-- attributes (address, size, smaller copies, alt text). For posts the caller can read.
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, photo_count int, cover jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs')
  from public.posts p
  where p.id = any(p_ids[1:100])
    and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;

-- ================================================================================================
-- 20261024000000_photo_carousel.sql
-- ================================================================================================

-- Photo posts as a carousel you read in the feed, with one description for all the photos. Cards
-- get every photo and the description, not just the first.

-- For photo posts, `content` too: it's small (the photos' attributes and one description), and
-- the card shows all of it.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs'),
    case when p.format = 'photo' then p.content end
  from public.posts p
  where p.id = any(p_ids[1:100])
    and (public.post_is_open(p) or p.author_id = (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;

-- ================================================================================================
-- 20261025000000_notification_people_order.sql
-- ================================================================================================

-- Grouped notifications name the newest people first. Reactions made in the same instant tied,
-- so the second name could be the newest person again ("Tomás and Tomás"). The latest
-- notification decides the order now, as it decides which one the entry shows.

create or replace function public.notification_groups(p_tab text, p_limit int)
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
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- ================================================================================================
-- 20261026000000_searchable_profiles.sql
-- ================================================================================================

-- One choice per writer instead of one per post: whether search engines may list their blog.
-- (AI crawlers are blocked for everyone, in robots.txt and the middleware; that isn't a setting.)

alter table public.profiles add column searchable boolean not null default true;
grant update (searchable) on public.profiles to authenticated;

alter table public.posts drop column allow_indexing;

-- ================================================================================================
-- 20261027000000_friends.sql
-- ================================================================================================

-- Public or Friends. Each post is one or the other; "Friends" means the people on the writer's own
-- private list (no requests, nobody sees who is on it, a mutual follow unlocks nothing). The
-- link-only "hidden" state goes. Whether someone may see a post is now decided in one place,
-- can_view_post(post, viewer); everything that shows posts asks it, directly or through
-- post_is_listed (live and public), which is what every public list is made of.

-- Friends -------------------------------------------------------------------------------

create table public.friends (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
create index friends_friend on public.friends (friend_id);
alter table public.friends enable row level security;
-- Only the owner sees or changes their list; nobody learns who is on it, or that they are.
create policy "owners see their friends" on public.friends for select
  using ((select auth.uid()) = owner_id);
create policy "owners add friends" on public.friends for insert
  with check ((select auth.uid()) = owner_id);
create policy "owners remove friends" on public.friends for delete
  using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.friends to authenticated;

create function public.is_friend(p_owner uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friends where owner_id = p_owner and friend_id = p_viewer);
$$;
revoke execute on function public.is_friend(uuid, uuid) from public, anon, authenticated;

-- Audience --------------------------------------------------------------------------------

alter table public.posts
  add column audience text not null default 'public' check (audience in ('public', 'friends'));
grant update (audience) on public.posts to authenticated;

-- Link-only posts become Friends posts (the safe side), then the state goes.
update public.posts set status = 'published', audience = 'friends' where status = 'hidden';
alter table public.posts drop constraint posts_status_check;
alter table public.posts add constraint posts_status_check
  check (status in ('draft', 'published', 'scheduled'));

-- The one check --------------------------------------------------------------------------

-- Out in the world: published (or scheduled and due), not hidden by moderators, author active.
create function public.post_is_live(p public.posts) returns boolean
language sql stable as $$
  select (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now()))
    and p.moderation = 'visible'
    and not public.is_suspended(p.author_id);
$$;
grant execute on function public.post_is_live(public.posts) to anon, authenticated;

-- Whether this viewer (null: signed out) may see this post. The author always; anyone else only
-- a live post, public or with them on the writer's friends list (and not blocked by the writer).
-- A future paid tier would be one more reason to answer yes here. Internal: it takes any viewer,
-- so clients can't call it (that would tell them who is on someone's list).
create function public.can_view_post(p public.posts, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author_id = p_viewer
    or (public.post_is_live(p)
        and (p.audience = 'public'
             or (p_viewer is not null
                 and public.is_friend(p.author_id, p_viewer)
                 and not public.is_blocked(p.author_id, p_viewer))));
$$;
revoke execute on function public.can_view_post(public.posts, uuid) from public, anon, authenticated;

-- The same, for whoever is asking. This is what row-level security uses.
create function public.post_visible_to_me(p public.posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_visible_to_me(public.posts) from public;
grant execute on function public.post_visible_to_me(public.posts) to anon, authenticated;

-- Listed: live and public. Every public list (trending, topics, search, RSS, the sitemap,
-- recommendations, email-only subscribers, suggestions) is built from this, so a Friends post
-- never reaches one of them.
create or replace function public.post_is_listed(p public.posts) returns boolean
language sql stable as $$
  select public.post_is_live(p) and p.audience = 'public';
$$;

drop policy "listed posts are public, everything else only for the author" on public.posts;
create policy "posts are visible to whoever may see them" on public.posts for select
  using (public.post_visible_to_me(posts));

-- A moderator can open a live post to review it; a Friends post only once it has been reported.
create function public.moderator_may_open(p public.posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and p.status <> 'draft' and p.published_at <= now()
    and (p.audience = 'public'
         or exists (select 1 from public.reports r where r.target_type = 'post' and r.target_id = p.id::text));
$$;
revoke execute on function public.moderator_may_open(public.posts) from public, anon, authenticated;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.can_view_post(p, (select auth.uid())) or public.moderator_may_open(p))
  );
$$;

create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.can_view_post(p, (select auth.uid())) or public.moderator_may_open(p));
$$;

create or replace function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p join public.profiles b on b.id = p.author_id
    where p.id = p_post_id
      and public.can_view_post(p, (select auth.uid()))
      and p.status <> 'draft'
      and not public.is_blocked(p.author_id, (select auth.uid()))
      and case p_kind
        when 'comment' then p.comments_enabled and b.allow_comments
        when 'reaction' then p.reactions_enabled and b.allow_reactions
        else false
      end
  );
$$;

create or replace function public.record_view(p_post_id uuid, p_viewer text, p_source text default 'direct')
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_live(p) and public.can_view_post(p, (select auth.uid()))
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;

create or replace function public.check_report_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() then
    return new;
  end if;
  if new.target_type = 'post' then
    if new.target_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (
         select 1 from public.posts p
         where p.id = new.target_id::uuid and public.post_is_live(p)
           and public.can_view_post(p, (select auth.uid()))
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif new.target_type = 'comment' then
    if new.target_id !~ '^[1-9][0-9]{0,17}$'
       or not exists (
         select 1 from public.comments c
         where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
           and public.post_visible(c.post_id)
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.profiles where id::text = new.target_id) then
    raise exception 'Nothing to report' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Saved posts, cards ------------------------------------------------------------------------

create or replace function public.post_can_be_saved(p_post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post
      and p.author_id <> (select auth.uid())
      and public.post_is_live(p)
      and public.can_view_post(p, (select auth.uid()))
  );
$$;

create or replace function public.saved_posts_page(p_offset int, p_limit int)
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
  order by s.created_at desc, p.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 51);
$$;

-- Cards also learn the audience, to mark Friends posts.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, audience text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format, p.audience,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs'),
    case when p.format = 'photo' then p.content end
  from public.posts p
  where p.id = any(p_ids[1:100]) and public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;

-- Blogs and the Following feed: everything the viewer may see ----------------------------

-- Like listed_posts, Friends posts included where the viewer is on the list (row-level security
-- on posts decides; this view only keeps posts that are live).
create view public.visible_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at
from public.posts p
where public.post_is_live(p);
grant select on public.visible_posts to anon, authenticated;

create or replace function public.blog_posts(
  p_author_id uuid, p_section_id uuid default null, p_query text default null,
  p_exclude_pinned boolean default false, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit int default 20
) returns setof public.listed_posts
language sql stable as $$
  select l.*
  from public.visible_posts l
  where l.author_id = p_author_id
    and (p_section_id is null or exists (
      select 1 from public.post_sections s where s.post_id = l.id and s.section_id = p_section_id))
    and (p_query is null or l.search_vector @@ to_tsquery('simple', p_query))
    and (not p_exclude_pinned or not l.pinned)
    and (p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id))
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.following_feed(
  p_before_at timestamptz default null, p_before_key text default null, p_limit int default 20
) returns table (feed_at timestamptz, feed_key text, post_id uuid, reposter_id uuid, repost_comment text)
language sql stable as $$
  select * from (
    select l.live_at, 'p' || l.id::text, l.id, null::uuid, null::text
    from public.visible_posts l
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

drop function public.following_posts(timestamptz, uuid, int);

-- Notifications and email go only to people who may see the post -------------------------

create or replace function public.notify(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null,
  p_comment bigint default null, p_emoji text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor or public.is_blocked(p_recipient, p_actor) then
    return;
  end if;
  -- A mention, a reply, a like on a post they can't see would give it away.
  if p_post is not null and not exists (
    select 1 from public.posts p where p.id = p_post and public.can_view_post(p, p_recipient)
  ) then
    return;
  end if;
  delete from public.notifications
  where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind
    and post_id is not distinct from p_post
    and comment_id is not distinct from p_comment
    and emoji is not distinct from p_emoji;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, emoji)
  values (p_recipient, p_actor, p_kind, p_post, p_comment, p_emoji);
end;
$$;

create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and (q.subscriber_id is not null or not public.is_friend(new.author_id, q.recipient_id));
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not exists (
      select 1 from public.email_muted_blogs m
      where m.user_id = f.follower_id and m.author_id = new.author_id
    )
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  -- Email-only subscribers have no account, so never a place on a friends list.
  if new.audience = 'public' then
    insert into public.post_email_queue (subscriber_id, post_id, send_after)
    select es.id, new.id, goes_live_at
    from public.email_subscribers es
    where es.author_id = new.author_id and es.confirmed_at is not null
    on conflict do nothing;
  end if;
  new.announced_at := now();
  return new;
end;
$$;

-- The new-post email: a follower gets it if they may see the post; a subscriber only for public.
CREATE OR REPLACE FUNCTION public.claim_post_emails(p_limit integer DEFAULT 100)
 RETURNS TABLE(id bigint, deliver boolean, email text, locale text, recipient_id uuid, subscriber_id uuid, post_id uuid, post_title text, post_slug text, post_excerpt text, author_id uuid, author_handle text, author_name text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.subscriber_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name,
      coalesce(u.email::text, es.email::text) as email,
      coalesce(s.locale, es.locale) as locale,
      c.send_after > now() - interval '2 days'
        and case
          when c.recipient_id is not null then
            public.post_is_live(p)
            and public.can_view_post(p, c.recipient_id)
            and s.email_new_posts
            and u.email is not null
            and not public.is_suspended(c.recipient_id)
            and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
            and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
            and not public.is_blocked(c.recipient_id, p.author_id)
            and not public.is_blocked(p.author_id, c.recipient_id)
          else public.post_is_listed(p) and es.confirmed_at is not null
        end as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
    left join public.email_subscribers es on es.id = c.subscriber_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.subscriber_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.delivered and e.sent_at > now() - interval '1 day'
          and e.recipient_id is not distinct from k.recipient_id
          and e.subscriber_id is not distinct from k.subscriber_id) as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.subscriber_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id,
    r.author_handle, nullif(r.display_name, '')
  from ranked r;
$function$;

-- The daily replies email: only posts the recipient may still see.
CREATE OR REPLACE FUNCTION public.claim_activity_emails(p_limit integer DEFAULT 50)
 RETURNS TABLE(user_id uuid, email text, locale text, items jsonb)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and ((s.email_activity and n.kind in ('comment', 'reply'))
            or (s.email_mentions and n.kind = 'mention'))
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since, due.email_activity,
      due.email_mentions
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and ((c.email_activity and n.kind in ('comment', 'reply'))
         or (c.email_mentions and n.kind = 'mention'))
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.can_view_post(p, c.user_id))
  from claimed c
  join auth.users u on u.id = c.user_id;
$function$;

-- Announcing reacts to the audience changing too (see announce_post).
drop trigger posts_announce on public.posts;
create trigger posts_announce before update of status, scheduled_at, audience on public.posts
  for each row execute function public.announce_post();

-- Gone with the link-only state.
drop function public.post_is_open(public.posts);
drop function public.request_post_link();

-- ================================================================================================
-- 20261028000000_private_images.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261029000000_follow_backs_alone.sql
-- ================================================================================================

-- Follow-backs aren't grouped with other new followers: each may offer "Add to friends?".

create or replace function public.notification_groups(p_tab text, p_limit int)
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- A follow from someone you follow (a follow-back) stays on its own: it may come with
      -- "Add to friends?".
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        and not (n.kind = 'follow' and exists (
          select 1 from public.follows f
          where f.follower_id = n.recipient_id and f.followee_id = n.actor_id))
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
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- ================================================================================================
-- 20261030000000_recommendations.sql
-- ================================================================================================

-- Reposts become recommendations. In Following, a post shows once, however many of the people
-- you follow recommend it ("Recommended by Kyle and Anna"), even if you follow its author too,
-- and moves up when someone recommends it. Readers can turn recommendations off (on by default).

alter table public.account_settings add column show_recommendations boolean not null default true;
grant update (show_recommendations) on public.account_settings to authenticated;

-- /@you/recommended is the recommendations page.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following', 'rss', 'reposts', 'recommended'));

drop function public.following_feed(timestamptz, text, int);
create function public.following_feed(
  p_before_at timestamptz default null, p_before_key text default null, p_limit int default 20
) returns table (
  feed_at timestamptz, feed_key text, post_id uuid,
  recommender_ids uuid[], recommender_count int, note text, note_by uuid
)
language sql stable as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  -- Posts by people you follow: public ones, and Friends ones where you're on the list.
  written as (
    select l.id, l.live_at from public.visible_posts l
    where l.author_id in (select id from followed)
  ),
  -- Public posts the people you follow recommend, unless you turned that off.
  recommended as (
    select r.post_id, r.user_id, r.comment, r.created_at
    from public.reposts r
    join public.listed_posts l on l.id = r.post_id
    where coalesce((select s.show_recommendations from public.account_settings s
                    where s.user_id = (select id from me)), true)
      and r.user_id in (select id from followed)
      and l.author_id is distinct from (select id from me)
      and not public.blocked_with_me(l.author_id)
  ),
  by_post as (
    select r.post_id, max(r.created_at) as recommended_at, count(*)::int as n,
      (array_agg(r.user_id order by r.created_at desc, r.user_id))[1:2] as ids,
      (array_agg(r.comment order by r.created_at desc) filter (where r.comment <> ''))[1] as note,
      (array_agg(r.user_id order by r.created_at desc) filter (where r.comment <> ''))[1] as note_by
    from recommended r
    group by r.post_id
  ),
  items as (
    select coalesce(w.id, b.post_id) as post_id,
      greatest(w.live_at, b.recommended_at) as at,
      coalesce(b.ids, '{}') as ids, coalesce(b.n, 0) as n, b.note, b.note_by
    from written w
    full join by_post b on b.post_id = w.id
  )
  select i.at, 'p' || i.post_id::text, i.post_id, i.ids, i.n, i.note, i.note_by
  from items i
  where p_before_at is null or (i.at, 'p' || i.post_id::text) < (p_before_at, p_before_key)
  order by i.at desc, 2 desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.following_feed(timestamptz, text, int) from public, anon;
grant execute on function public.following_feed(timestamptz, text, int) to authenticated;

-- ================================================================================================
-- 20261031000000_one_composer.sql
-- ================================================================================================

-- One composer. A post's photos are a gallery block at its start; a post with one is a photo
-- post (shown as a carousel), anything else a text post. The format follows the content, so it
-- can't disagree with it. Short text posts (no headings, images or embeds; about a minute to
-- read) are shown whole in feeds.

create function public.set_post_format() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.format := case
    when jsonb_path_exists(new.content, 'strict $.content[*] ? (@.type == "gallery")') then 'photo'
    else 'text'
  end;
  return new;
end;
$$;
create trigger posts_format before insert or update of content on public.posts
  for each row execute function public.set_post_format();

-- A photo post goes out with a title, at least one photo and some words. (Posts from before the
-- gallery block aren't checked; there are none outside local test data.)
alter table public.posts drop constraint photo_posts_have_a_title_and_photos;
alter table public.posts add constraint photo_posts_are_complete check (
  format = 'text'
  or status = 'draft'
  or (btrim(title) <> ''
      and jsonb_path_exists(content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]')
      and jsonb_path_exists(content, 'strict $.** ? (@.type == "text" && @.text like_regex "\\S")'))
) not valid;

-- Cards: the photos of a photo post, and the whole of a short text post.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, audience text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format, p.audience,
    coalesce(jsonb_array_length(jsonb_path_query_first(p.content,
      'strict $.content[*] ? (@.type == "gallery").attrs.photos')), 0)::int,
    jsonb_path_query_first(p.content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]'),
    case
      when p.format = 'photo' then p.content
      when p.word_count <= 150
        and not jsonb_path_exists(p.content,
          'strict $.content[*] ? (@.type == "heading" || @.type == "image" || @.type == "embed" || @.type == "tableOfContents")')
        then p.content
    end
  from public.posts p
  where p.id = any(p_ids[1:100]) and public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;

-- ================================================================================================
-- 20261101000000_topic_list.sql
-- ================================================================================================

-- The fixed topic list, curated by Quire: 24 topics. Addresses stay English (/topics/tech); the
-- names are translated in the app (messages, Topics.names). Topics that left the list take their
-- tags and follows with them (local test data only).

delete from public.topics where slug not in (
  'life', 'poetry', 'stories', 'writing', 'books', 'film', 'music', 'art', 'design', 'photography',
  'culture', 'travel', 'food', 'nature', 'health', 'sport', 'learning', 'work', 'philosophy',
  'psychology', 'history', 'tech', 'languages', 'games'
);

insert into public.topics (slug, name, position) values
  ('life', 'Life', 1),
  ('poetry', 'Poetry', 2),
  ('stories', 'Stories', 3),
  ('writing', 'Writing', 4),
  ('books', 'Books', 5),
  ('film', 'Film & TV', 6),
  ('music', 'Music', 7),
  ('art', 'Art', 8),
  ('design', 'Design', 9),
  ('photography', 'Photography', 10),
  ('culture', 'Culture', 11),
  ('travel', 'Travel', 12),
  ('food', 'Food', 13),
  ('nature', 'Nature', 14),
  ('health', 'Health', 15),
  ('sport', 'Sport', 16),
  ('learning', 'Learning', 17),
  ('work', 'Work & Money', 18),
  ('philosophy', 'Philosophy', 19),
  ('psychology', 'Psychology', 20),
  ('history', 'History', 21),
  ('tech', 'Science & Tech', 22),
  ('languages', 'Languages', 23),
  ('games', 'Games', 24)
on conflict (slug) do update set name = excluded.name, position = excluded.position;

-- ================================================================================================
-- 20261102000000_no_draft_sharing.sql
-- ================================================================================================

-- Drafts are no longer shared by link: a preview is its author's alone. A key that let anyone
-- read an unpublished post was a way to pass around content no one could see, report or review.
alter table public.posts drop column share_key;

-- ================================================================================================
-- 20261103000000_publish_settings.sql
-- ================================================================================================

-- Publish settings, trimmed: share buttons and related posts are simply there (no switches),
-- and a blog can pin up to three posts.

alter table public.posts drop column sharing_enabled, drop column show_related;

-- Up to three pinned posts; pinning a fourth unpins the one pinned longest ago. pinned_at is the
-- database's (clients can't write it); posts pinned before it existed count as the oldest.
drop trigger posts_unpin_previous on public.posts;
drop function public.unpin_previous();
drop index public.posts_one_pinned_per_author;
alter table public.posts add column pinned_at timestamptz;

create function public.keep_three_pins() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.pinned then
    new.pinned_at := null;
  elsif tg_op = 'INSERT' or not old.pinned then
    new.pinned_at := clock_timestamp();
    -- Two pins at once (two tabs) still end with three: one at a time per writer.
    perform pg_advisory_xact_lock(hashtextextended('pins:' || new.author_id::text, 0));
    update public.posts set pinned = false, pin_color = null
      where id in (
        select id from public.posts
        where author_id = new.author_id and pinned and id <> new.id
        order by pinned_at desc nulls last
        offset 2
      );
  else
    new.pinned_at := old.pinned_at;
  end if;
  return new;
end;
$$;

create trigger posts_keep_three_pins before insert or update of pinned on public.posts
  for each row execute function public.keep_three_pins();

-- ================================================================================================
-- 20261104000000_post_type_at_creation.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261105000000_photo_descriptions.sql
-- ================================================================================================

-- A photo post goes out with about a sentence on its photos, not one character: at least 30
-- characters of text, spaces not counted (the editor shows how many are left, and counts the same
-- way: MIN_DESCRIPTION_CHARS). Checked when a post goes out or its text changes, so posts already
-- out aren't touched by a moderator hiding them or a writer pinning them.
create function public.posts_say_enough() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.format = 'photo' and new.status in ('published', 'scheduled')
     and (tg_op = 'INSERT' or old.status = 'draft' or new.content is distinct from old.content)
     and (
       select coalesce(sum(char_length(regexp_replace(t #>> '{}',
         '[[:space:]\u00a0\u2007\u202f\u200b\ufeff]', '', 'g'))), 0)
       from jsonb_path_query(new.content, 'strict $.**.text') as t
     ) < 30 then
    raise exception 'a photo post needs a sentence or so about its photos'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger posts_say_enough before insert or update of status, content on public.posts
  for each row execute function public.posts_say_enough();

-- ================================================================================================
-- 20261106000000_follow_lists.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261107000000_handle_first.sql
-- ================================================================================================

-- Choosing a handle (and a name, and topics) is the first thing an account does, and nothing can
-- be skipped: the app sends a new account to /welcome from every page. The temporary handle given
-- at sign-up still exists (the profile is made then, and handles are required), but nothing goes
-- out under it: no posts, comments, reactions, follows, recommendations, likes or reports until a
-- real handle is chosen. Its blog page doesn't exist either (the app answers 404).
create function public.guard_handle_chosen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  row jsonb := to_jsonb(new);
  actor uuid := (row ->> tg_argv[0])::uuid;
begin
  if public.is_service_role() then
    return new;
  end if;
  -- A post only counts once it goes out; drafts are the writer's own. (Read through jsonb: the
  -- other tables have no status.)
  if tg_table_name = 'posts'
     and (row ->> 'status' = 'draft' or actor is distinct from (select auth.uid())) then
    return new;
  end if;
  if public.is_placeholder_handle((select handle::text from public.profiles where id = actor)) then
    raise exception 'Choose a handle first' using errcode = 'P0001', hint = 'handle_needed';
  end if;
  return new;
end;
$$;

create trigger posts_handle_chosen before insert or update of status on public.posts
  for each row execute function public.guard_handle_chosen('author_id');
create trigger comments_handle_chosen before insert on public.comments
  for each row execute function public.guard_handle_chosen('author_id');
create trigger reactions_handle_chosen before insert on public.reactions
  for each row execute function public.guard_handle_chosen('user_id');
create trigger follows_handle_chosen before insert on public.follows
  for each row execute function public.guard_handle_chosen('follower_id');
create trigger reposts_handle_chosen before insert on public.reposts
  for each row execute function public.guard_handle_chosen('user_id');
create trigger comment_likes_handle_chosen before insert on public.comment_likes
  for each row execute function public.guard_handle_chosen('user_id');
create trigger reports_handle_chosen before insert on public.reports
  for each row execute function public.guard_handle_chosen('reporter_id');

-- ================================================================================================
-- 20261108000000_read_later_oldest.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261109000000_private_follow_lists.sql
-- ================================================================================================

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

-- ================================================================================================
-- 20261110000000_friend_requests.sql
-- ================================================================================================

-- Friends are mutual now. "Add to friends" sends a request (and follows); the other person
-- accepts or declines. Accepting makes both friends, each on the other's list, and follows back
-- if needed, so friends are always mutual followers. Declining is quiet. Removing a friend, or
-- either unfollowing the other, ends it on both sides. Friends posts still go only to the
-- writer's list: is_friend(owner, viewer) and can_view_post are unchanged.

-- Requests -------------------------------------------------------------------------------

create table public.friend_requests (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index friend_requests_to on public.friend_requests (to_id);
alter table public.friend_requests enable row level security;
-- Both people see a request between them; the sender may take it back, the receiver decline.
create policy "a request is seen by both" on public.friend_requests for select
  using ((select auth.uid()) in (from_id, to_id));
create policy "senders cancel, receivers decline" on public.friend_requests for delete
  using ((select auth.uid()) in (from_id, to_id));
grant select, delete on public.friend_requests to authenticated;

-- Taking a request back, or declining it, takes its notification with it (quietly).
create function public.friend_request_withdrawn() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.unnotify(old.to_id, old.from_id, 'friend_request');
  return old;
end;
$$;
create trigger friend_requests_withdrawn after delete on public.friend_requests
  for each row execute function public.friend_request_withdrawn();

-- Friendship, both ways ------------------------------------------------------------------

-- A friendship is two rows, one per side; adding or removing one side keeps the other in step.
create function public.mirror_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.friends (owner_id, friend_id) values (new.friend_id, new.owner_id)
    on conflict do nothing;
    return new;
  end if;
  delete from public.friends where owner_id = old.friend_id and friend_id = old.owner_id;
  return old;
end;
$$;
create trigger friends_mirror after insert or delete on public.friends
  for each row execute function public.mirror_friendship();

-- Clients no longer add friends directly: that happens by accepting a request.
drop policy "owners add friends" on public.friends;
revoke insert on public.friends from authenticated;

-- Existing lists were one-way; nothing ever accepted them. (Sample data only, before launch.)
delete from public.friends;

-- Sending and accepting --------------------------------------------------------------------

-- Not to yourself, not across a block, not while suspended or still on a sign-up handle.
create function public.check_friend_request(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Invalid friend request' using errcode = 'P0001';
  end if;
  if public.is_suspended(p_from) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if public.is_placeholder_handle((select handle::text from public.profiles where id = p_from)) then
    raise exception 'Choose a handle first' using errcode = 'P0001', hint = 'handle_needed';
  end if;
  if public.is_blocked(p_from, p_to) or public.is_blocked(p_to, p_from) then
    raise exception 'Blocked' using errcode = 'P0001', hint = 'blocked';
  end if;
end;
$$;
revoke execute on function public.check_friend_request(uuid, uuid) from public, anon, authenticated;

-- Make two people friends: a row each way, and each following the other.
create function public.befriend(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.friends (owner_id, friend_id) values (p_a, p_b) on conflict do nothing;
  insert into public.follows (follower_id, followee_id) values (p_a, p_b) on conflict do nothing;
  insert into public.follows (follower_id, followee_id) values (p_b, p_a) on conflict do nothing;
  delete from public.friend_requests
  where (from_id = p_a and to_id = p_b) or (from_id = p_b and to_id = p_a);
end;
$$;
revoke execute on function public.befriend(uuid, uuid) from public, anon, authenticated;

-- "Add to friends": a request to them (and a follow). If they'd already asked you, that's a yes.
-- Returns the state that results: 'sent' or 'friends'.
create function public.send_friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  perform public.check_friend_request(me, p_to);
  if exists (select 1 from public.friends where owner_id = me and friend_id = p_to) then
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_id = p_to and to_id = me) then
    perform public.befriend(me, p_to);
    perform public.notify(p_to, me, 'friend_accepted');
    return 'friends';
  end if;
  -- Not faster than a person would: at most 20 requests an hour.
  if (select count(*) from public.friend_requests
      where from_id = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many in a short time' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.follows (follower_id, followee_id) values (me, p_to) on conflict do nothing;
  insert into public.friend_requests (from_id, to_id) values (me, p_to) on conflict do nothing;
  perform public.notify(p_to, me, 'friend_request');
  return 'sent';
end;
$$;
revoke execute on function public.send_friend_request(uuid) from public, anon;
grant execute on function public.send_friend_request(uuid) to authenticated;

-- Accept a request someone sent you.
create function public.accept_friend_request(p_from uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  perform public.check_friend_request(me, p_from);
  if not exists (select 1 from public.friend_requests where from_id = p_from and to_id = me) then
    raise exception 'No such request' using errcode = 'P0001';
  end if;
  perform public.befriend(me, p_from);
  perform public.notify(p_from, me, 'friend_accepted');
end;
$$;
revoke execute on function public.accept_friend_request(uuid) from public, anon;
grant execute on function public.accept_friend_request(uuid) to authenticated;

-- Ending ------------------------------------------------------------------------------------

-- Unfollowing someone ends the friendship (friends are mutual followers) and withdraws any
-- request you'd sent them.
create function public.end_friendship_on_unfollow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friends where owner_id = old.follower_id and friend_id = old.followee_id;
  delete from public.friend_requests where from_id = old.follower_id and to_id = old.followee_id;
  return old;
end;
$$;
create trigger follows_end_friendship after delete on public.follows
  for each row execute function public.end_friendship_on_unfollow();

-- A block ends the friendship and any request between the two (the follows go already).
create or replace function public.end_follows_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and followee_id = new.blocked_id)
     or (follower_id = new.blocked_id and followee_id = new.blocker_id);
  delete from public.friends
  where (owner_id = new.blocker_id and friend_id = new.blocked_id)
     or (owner_id = new.blocked_id and friend_id = new.blocker_id);
  delete from public.friend_requests
  where (from_id = new.blocker_id and to_id = new.blocked_id)
     or (from_id = new.blocked_id and to_id = new.blocker_id);
  delete from public.notifications
  where recipient_id = new.blocker_id and actor_id = new.blocked_id;
  delete from public.reposts r
  using public.posts p
  where r.post_id = p.id and p.author_id = new.blocker_id and r.user_id = new.blocked_id;
  return new;
end;
$$;

-- Notifications and pushes -------------------------------------------------------------------

-- Requests and acceptances sit with followers in the bell's tabs, each on its own.
create or replace function public.notification_groups(p_tab text, p_limit int)
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- A follow from someone you follow (a follow-back) stays on its own: it may come with
      -- "Send a friend request?".
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        and not (n.kind = 'follow' and exists (
          select 1 from public.follows f
          where f.follower_id = n.recipient_id and f.followee_id = n.actor_id))
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind in ('follow', 'friend_request', 'friend_accepted')
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- The two new kinds can be pushed, chosen with new followers.
alter table public.profiles drop constraint profiles_push_kinds_check;
alter table public.profiles add constraint profiles_push_kinds_check
  check (push_kinds <@ array['comment', 'reply', 'mention', 'follow', 'friend_request',
    'friend_accepted', 'repost', 'new_post', 'reaction', 'comment_like']);
update public.profiles set push_kinds = push_kinds || array['friend_request', 'friend_accepted']
where 'follow' = any(push_kinds);

-- ================================================================================================
-- 20261111000000_no_per_blog_mute.sql
-- ================================================================================================

-- Following a blog means getting its new posts by email, as long as new-post emails are on at
-- all (Settings → Notifications). The switch per blog goes: the envelope next to Follow, the
-- list of muted blogs in Settings, and the "stop emails from this blog" link in each email
-- (that link now stops new-post emails altogether).

create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and (q.subscriber_id is not null or not public.is_friend(new.author_id, q.recipient_id));
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  -- Email-only subscribers have no account, so never a place on a friends list.
  if new.audience = 'public' then
    insert into public.post_email_queue (subscriber_id, post_id, send_after)
    select es.id, new.id, goes_live_at
    from public.email_subscribers es
    where es.author_id = new.author_id and es.confirmed_at is not null
    on conflict do nothing;
  end if;
  new.announced_at := now();
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.claim_post_emails(p_limit integer DEFAULT 100)
 RETURNS TABLE(id bigint, deliver boolean, email text, locale text, recipient_id uuid, subscriber_id uuid, post_id uuid, post_title text, post_slug text, post_excerpt text, author_id uuid, author_handle text, author_name text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.subscriber_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name,
      coalesce(u.email::text, es.email::text) as email,
      coalesce(s.locale, es.locale) as locale,
      c.send_after > now() - interval '2 days'
        and case
          when c.recipient_id is not null then
            public.post_is_live(p)
            and public.can_view_post(p, c.recipient_id)
            and s.email_new_posts
            and u.email is not null
            and not public.is_suspended(c.recipient_id)
            and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
            and not public.is_blocked(c.recipient_id, p.author_id)
            and not public.is_blocked(p.author_id, c.recipient_id)
          else public.post_is_listed(p) and es.confirmed_at is not null
        end as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
    left join public.email_subscribers es on es.id = c.subscriber_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.subscriber_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.delivered and e.sent_at > now() - interval '1 day'
          and e.recipient_id is not distinct from k.recipient_id
          and e.subscriber_id is not distinct from k.subscriber_id) as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.subscriber_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id,
    r.author_handle, nullif(r.display_name, '')
  from ranked r;
$function$;

-- What goes in someone's digest: new posts from blogs they follow (up to ten), and the week's
-- trending posts they haven't seen there (up to five). Nothing from anyone they blocked or who
-- blocked them, and nothing of their own.
create or replace function public.digest_posts(p_user uuid, p_since timestamptz, p_following boolean, p_trending boolean)
returns table (
  section text,
  post_id uuid,
  title text,
  slug text,
  excerpt text,
  author_handle text,
  author_name text,
  live_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with followed as (
    select l.id, l.title, l.slug, l.excerpt, l.author_id, l.live_at
    from public.listed_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = p_user
    where p_following and l.live_at >= p_since
      and not public.is_blocked(p_user, l.author_id)
      and not public.is_blocked(l.author_id, p_user)
    order by l.view_count desc, l.live_at desc
    limit 10
  ),
  trending as (
    select t.id, t.title, t.slug, t.excerpt, t.author_id, t.live_at
    from public.trending_posts t
    where p_trending and t.live_at >= now() - interval '7 days'
      and t.author_id <> p_user
      and t.id not in (select id from followed)
      and not public.is_blocked(p_user, t.author_id)
      and not public.is_blocked(t.author_id, p_user)
    order by t.score desc
    limit 5
  )
  select x.section, x.id, x.title, x.slug, x.excerpt, a.handle::text, nullif(a.display_name, ''), x.live_at
  from (
    select 'following' as section, f.*, 0 as part from followed f
    union all
    select 'trending', t.*, 1 from trending t
  ) x
  join public.profiles a on a.id = x.author_id
  order by x.part, x.live_at desc;
$$;

drop table public.email_muted_blogs;

-- ================================================================================================
-- 20261112000000_topic_week.sql
-- ================================================================================================

-- Beside the home feed each topic says how lively it is: its listed posts that went live in the
-- last seven days.
create or replace view public.topic_stats as
select t.slug, t.name, t.position,
  (select count(*) from public.topic_follows f where f.topic = t.slug)::int as followers,
  (select count(*) from public.post_topics pt
     join public.posts p on p.id = pt.post_id
     where pt.topic = t.slug and public.post_is_listed(p))::int as posts,
  (select count(*) from public.post_topics pt
     join public.listed_posts l on l.id = pt.post_id
     where pt.topic = t.slug and l.live_at > now() - interval '7 days')::int as posts_this_week
from public.topics t;

-- ================================================================================================
-- 20261113000000_friends_sections.sql
-- ================================================================================================

-- A section can be for friends only: it shows in the blog's menu, and opens, only for the
-- writer and the people on their friends list. It may hold public posts as well as Friends
-- posts; a public post in it is still public everywhere else (feeds, search, its own address).
-- Only the section, its name and its page are kept from everyone else.
alter table public.sections
  add column audience text not null default 'public' check (audience in ('public', 'friends'));

-- Who may see a section: everyone, or the writer and their friends.
create function public.section_visible(s public.sections) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.audience = 'public'
    or s.owner_id = (select auth.uid())
    or public.is_friend(s.owner_id, (select auth.uid()));
$$;
revoke execute on function public.section_visible(public.sections) from public;
grant execute on function public.section_visible(public.sections) to anon, authenticated;

drop policy "sections are public" on public.sections;
create policy "sections people may see" on public.sections for select
  using (public.section_visible(sections));

-- ================================================================================================
-- 20261010120000_age_confirmed.sql
-- ================================================================================================

-- Accounts confirm they're at least 16 (the age for consenting to data processing yourself in
-- Germany, and the Terms' minimum) on the welcome step. The database keeps when: the person sets
-- the column, the clock sets the time, and it can't be taken back. Leaving the temporary sign-up
-- handle needs it, so nobody gets a blog without saying so.
alter table public.profiles add column age_confirmed_at timestamptz;
grant update (age_confirmed_at) on public.profiles to authenticated;

create function public.guard_age_confirmed() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Once confirmed, always confirmed, at the time it happened; and the time is the database's.
  if old.age_confirmed_at is not null then
    new.age_confirmed_at := old.age_confirmed_at;
  elsif new.age_confirmed_at is not null then
    new.age_confirmed_at := now();
  end if;
  -- Only the person themselves (the app) is asked; the dashboard, seeds and tests are not.
  if (select auth.uid()) = new.id
    and public.is_placeholder_handle(old.handle::text)
    and not public.is_placeholder_handle(new.handle::text)
    and new.age_confirmed_at is null then
    raise exception 'Confirm your age first' using errcode = 'P0001', hint = 'age_needed';
  end if;
  return new;
end;
$$;
create trigger profiles_age_confirmed before update on public.profiles
  for each row execute function public.guard_age_confirmed();

-- ================================================================================================
-- 20261010130000_official_account.sql
-- ================================================================================================

-- Quire's own account: the blog where Quire posts its updates. Every account follows it from the
-- moment it picks a handle (and may unfollow, like any blog). Its posts reach the feed and the
-- bell, never email or browser notifications: a follow nobody chose shouldn't fill inboxes. It
-- carries an "Official" mark, can't be befriended, isn't suggested, and handles that could pass
-- for it are reserved. The dashboard makes an account official (docs/launch.md §9).

alter table public.profiles add column official boolean not null default false;
-- No grant: only the dashboard (make_official) sets it.

-- Handles that read as Quire speaking: the reserved words, and any word that starts with "quire"
-- (quire-team, the_quire, quirehq), but not words that merely contain it (esquire, acquire).
create or replace function public.is_reserved_handle(p_handle text) returns boolean
language sql immutable as $$
  select lower(p_handle) in (
    'quire', 'quireblog', 'admin', 'administrator', 'root', 'system', 'staff', 'team', 'official',
    'support', 'help', 'security', 'moderator', 'moderators', 'mod', 'mods', 'abuse', 'legal',
    'privacy', 'about', 'settings', 'login', 'signup', 'api', 'www', 'mail', 'news', 'blog',
    'null', 'undefined', 'deleted', 'anonymous', 'everyone'
  ) or lower(p_handle) ~ '(^|[-_])quire';
$$;

-- The official account may hold a reserved handle (that's what they're kept for).
create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  held public.handle_history;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  if public.is_placeholder_handle(new.handle)
     or (public.is_reserved_handle(new.handle) and not new.official)
     or exists (select 1 from public.retired_handles r
                where r.handle = new.handle and (r.until is null or r.until > now())) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  select * into held from public.handle_history where handle = new.handle;
  if found and held.profile_id <> new.id and held.changed_at > now() - public.handle_hold() then
    raise exception 'Handle on hold until %', held.changed_at + public.handle_hold()
      using errcode = 'P0001', hint = 'handle_on_hold';
  end if;
  -- Each change holds a handle, so changing often would let one person hoard many. Leaving the
  -- placeholder doesn't count.
  if not public.is_placeholder_handle(old.handle)
     and (select count(*) from public.handle_history
          where profile_id = new.id and changed_at > now() - interval '30 days'
            and not public.is_placeholder_handle(handle)) >= 5 then
    raise exception 'Too many handle changes' using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

-- Make an account Quire's own: handle @quire, the mark, and every account with a handle following
-- it. Run from the dashboard: select public.make_official('<the account''s id>');
create function public.make_official(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles
  set official = true, handle = 'quire', age_confirmed_at = coalesce(age_confirmed_at, now())
  where id = p_user;
  if not found then
    raise exception 'No such account' using errcode = 'P0001';
  end if;
  insert into public.follows (follower_id, followee_id)
  select p.id, p_user from public.profiles p
  where p.id <> p_user and not public.is_placeholder_handle(p.handle::text)
  on conflict do nothing;
end;
$$;
revoke execute on function public.make_official(uuid) from public, anon, authenticated;
grant execute on function public.make_official(uuid) to service_role;

-- A new account follows Quire as it leaves its temporary handle.
create function public.follow_official() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_placeholder_handle(old.handle::text)
     and not public.is_placeholder_handle(new.handle::text) then
    insert into public.follows (follower_id, followee_id)
    select new.id, p.id from public.profiles p where p.official and p.id <> new.id
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.follow_official() from public, anon, authenticated;
create trigger profiles_follow_official after update of handle on public.profiles
  for each row execute function public.follow_official();

create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
  from_quire boolean := exists (select 1 from public.profiles where id = new.author_id and official);
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and (q.subscriber_id is not null or not public.is_friend(new.author_id, q.recipient_id));
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  -- Quire's own updates reach everyone through the follow it starts with: the feed and the bell,
  -- never a browser notification (marked as pushed) nor an email.
  insert into public.notifications
    (recipient_id, actor_id, kind, post_id, created_at, visible_at, pushed_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at,
    case when from_quire then now() end
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and not from_quire
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  -- Email-only subscribers have no account, so never a place on a friends list.
  if new.audience = 'public' then
    insert into public.post_email_queue (subscriber_id, post_id, send_after)
    select es.id, new.id, goes_live_at
    from public.email_subscribers es
    where es.author_id = new.author_id and es.confirmed_at is not null
    on conflict do nothing;
  end if;
  new.announced_at := now();
  return new;
end;
$$;

create or replace function public.suggested_blogs(p_limit int default 5)
returns table (profile_id uuid, reason text, score float8)
language sql stable security invoker as $$
  with me as (
    select (select auth.uid()) as id
  ),
  followed as (
    select f.followee_id as id from public.follows f where f.follower_id = (select id from me)
  ),
  my_topics as (
    select t.topic from public.topic_follows t where t.user_id = (select id from me)
  ),
  mutual as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    where f.follower_id in (select id from followed)
    group by f.followee_id
    order by n desc limit 200
  ),
  topical as (
    select l.author_id as id, count(*)::int as n
    from public.post_topics pt
    join public.listed_posts l on l.id = pt.post_id
    where pt.topic in (select topic from my_topics) and l.live_at > now() - interval '90 days'
    group by l.author_id
    order by n desc limit 200
  ),
  popular as (
    select f.followee_id as id, count(*)::int as n from public.follows f
    group by f.followee_id
    order by n desc limit 200
  ),
  recent as (
    select l.author_id as id from public.listed_posts l
    where l.live_at > now() - interval '30 days'
    group by l.author_id
    order by max(l.live_at) desc limit 200
  ),
  candidates as (
    select id from mutual union select id from topical union select id from popular
    union select id from recent
  ),
  scored as (
    select c.id,
      coalesce((select n from mutual m where m.id = c.id), 0) as mutual,
      coalesce((select n from topical t where t.id = c.id), 0) as topical,
      (select count(*) from public.follows f where f.followee_id = c.id)::int as followers,
      (select max(l.live_at) from public.listed_posts l where l.author_id = c.id) as last_post
    from candidates c
    join public.profiles p on p.id = c.id
    where c.id is distinct from (select id from me)
      and c.id not in (select id from followed)
      and not public.is_placeholder_handle(p.handle)
      and not p.official -- Everyone starts out following Quire; it isn't a suggestion.
      and not public.blocked_with_me(c.id)
  )
  select s.id,
    case when s.mutual > 0 then 'mutual' when s.topical > 0 then 'topic' else 'popular' end,
    (1 + 3 * ln(1 + s.mutual) + 1.5 * ln(1 + s.topical) + ln(1 + s.followers))
      * case when s.last_post > now() - interval '30 days' then 1 else 0.5 end
  from scored s
  where s.last_post is not null -- Only blogs with something to read (listed, so not suspended).
  order by 3 desc, s.id
  limit least(greatest(p_limit, 1), 20);
$$;

create or replace function public.check_friend_request(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_from = p_to then
    raise exception 'Invalid friend request' using errcode = 'P0001';
  end if;
  if public.is_suspended(p_from) then
    raise exception 'Account suspended' using errcode = 'P0001', hint = 'suspended';
  end if;
  if public.is_placeholder_handle((select handle::text from public.profiles where id = p_from)) then
    raise exception 'Choose a handle first' using errcode = 'P0001', hint = 'handle_needed';
  end if;
  -- Quire's own account is followed by everyone and is nobody's friend.
  if exists (select 1 from public.profiles where id in (p_from, p_to) and official) then
    raise exception 'Not with Quire' using errcode = 'P0001', hint = 'official';
  end if;
  if public.is_blocked(p_from, p_to) or public.is_blocked(p_to, p_from) then
    raise exception 'Blocked' using errcode = 'P0001', hint = 'blocked';
  end if;
end;
$$;

-- ================================================================================================
-- 20261010140000_reader_days.sql
-- ================================================================================================

-- Days are the reader's. Same-day notifications ("Anna and 3 others reacted…") and the Stats
-- periods and chart now start at midnight where the reader is, not in UTC; the app passes its
-- time zone (from the browser, see src/i18n/time-zone.ts). Views keep their UTC day: each is
-- stored as a day, not a moment, so a view near midnight may count on the day next to it.

-- A time zone Postgres knows, or UTC.
create function public.safe_time_zone(p_zone text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_zone is null or length(p_zone) > 64 then
    return 'UTC';
  end if;
  perform timestamptz '2000-01-01 00:00+00' at time zone p_zone;
  return p_zone;
exception when others then
  return 'UTC';
end;
$$;
revoke execute on function public.safe_time_zone(text) from public, anon;
grant execute on function public.safe_time_zone(text) to authenticated;

drop function public.notification_groups(text, int);
create function public.notification_groups(p_tab text, p_limit int, p_time_zone text default 'UTC')
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- A follow from someone you follow (a follow-back) stays on its own: it may come with
      -- "Send a friend request?".
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        and not (n.kind = 'follow' and exists (
          select 1 from public.follows f
          where f.follower_id = n.recipient_id and f.followee_id = n.actor_id))
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone public.safe_time_zone(p_time_zone), 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind in ('follow', 'friend_request', 'friend_accepted')
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;
revoke execute on function public.notification_groups(text, int, text) from public, anon;
grant execute on function public.notification_groups(text, int, text) to authenticated;

drop function public.writer_stats(int);
create function public.writer_stats(p_days int default 30, p_time_zone text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  tz text := public.safe_time_zone(p_time_zone);
  -- The writer's own today, and the midnights that start each period there.
  today date := (now() at time zone tz)::date;
  since date := today - (span - 1);
  before date := today - (2 * span - 1);
  since_at timestamptz := since::timestamp at time zone tz;
  before_at timestamptz := before::timestamp at time zone tz;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', span,
    'views', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= since),
    'views_before', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= before and v.viewed_on < since),
    'followers', (select count(*) from public.follows where followee_id = me),
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since_at),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before_at and created_at < since_at),
    'subscribers', (select count(*) from public.email_subscribers where author_id = me and confirmed_at is not null),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since_at),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since_at),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since_at),
    'sources', coalesce((
      select jsonb_object_agg(x.source, x.n)
      from (
        select v.source, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since
        group by v.source
      ) x
    ), '{}'::jsonb),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'views', coalesce(v.n, 0), 'followers', coalesce(f.n, 0)) order by g.day)
      from generate_series(since, today, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select (created_at at time zone tz)::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since_at group by 1
      ) f on f.day = g.day::date
    ),
    'posts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.views desc, t.total_views desc)
      from (
        select p.id, p.title, p.slug, p.published_at as live_at, p.view_count as total_views,
          (select count(*) from public.post_view_events v where v.post_id = p.id and v.viewed_on >= since) as views,
          (select count(*) from public.reactions r where r.post_id = p.id and r.user_id <> me) as reactions,
          (select count(*) from public.comments c where c.post_id = p.id and c.author_id <> me and c.deleted_at is null) as comments,
          (select count(*) from public.reposts rp where rp.post_id = p.id and rp.user_id <> me) as reposts
        from public.posts p
        where p.author_id = me and p.published_at is not null and p.status <> 'draft'
        order by views desc, p.view_count desc
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.writer_stats(int, text) from public, anon;
grant execute on function public.writer_stats(int, text) to authenticated;

-- ================================================================================================
-- 20261010150000_one_friend_entry.sql
-- ================================================================================================

-- One action, one entry in the bell. Asking to be friends follows too, and accepting follows back,
-- so each made a "started following you" entry beside "wants to be friends" or "accepted your
-- friend request". The follow made by the friend action now goes without its own entry. A follow
-- that already existed keeps its old entry.

create or replace function public.befriend(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  added int;
begin
  insert into public.friends (owner_id, friend_id) values (p_a, p_b) on conflict do nothing;
  -- A follow that comes with becoming friends says nothing the friendship doesn't: its "started
  -- following you" entry goes, and the acceptance speaks for it.
  insert into public.follows (follower_id, followee_id) values (p_a, p_b) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.unnotify(p_b, p_a, 'follow');
  end if;
  insert into public.follows (follower_id, followee_id) values (p_b, p_a) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.unnotify(p_a, p_b, 'follow');
  end if;
  delete from public.friend_requests
  where (from_id = p_a and to_id = p_b) or (from_id = p_b and to_id = p_a);
end;
$$;

create or replace function public.send_friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  added int;
begin
  perform public.check_friend_request(me, p_to);
  if exists (select 1 from public.friends where owner_id = me and friend_id = p_to) then
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_id = p_to and to_id = me) then
    perform public.befriend(me, p_to);
    perform public.notify(p_to, me, 'friend_accepted');
    return 'friends';
  end if;
  -- Not faster than a person would: at most 20 requests an hour.
  if (select count(*) from public.friend_requests
      where from_id = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many in a short time' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.follows (follower_id, followee_id) values (me, p_to) on conflict do nothing;
  get diagnostics added = row_count;
  insert into public.friend_requests (from_id, to_id) values (me, p_to) on conflict do nothing;
  perform public.notify(p_to, me, 'friend_request');
  -- The follow that comes with asking is part of the request: one entry, not two.
  if added > 0 then
    perform public.unnotify(p_to, me, 'follow');
  end if;
  return 'sent';
end;
$$;

-- ================================================================================================
-- 20261010160000_follows_grouped.sql
-- ================================================================================================

-- Follow-backs group like other follows. They were kept apart so each could offer "Send a friend
-- request?"; the bell no longer has that button (asking is done on the person's blog), so the
-- day's follows make one entry again.

create or replace function public.notification_groups(p_tab text, p_limit int, p_time_zone text default 'UTC')
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      -- Same thing, same day, one entry ("Anna and 3 others followed you").
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone public.safe_time_zone(p_time_zone), 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind in ('follow', 'friend_request', 'friend_accepted')
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- ================================================================================================
-- 20261010170000_reads_and_ranking.sql
-- ================================================================================================

-- Ranking, round two. A "read" (the reader reached the end of a post, having stayed a while)
-- counts more than a view, which only means the page opened. Long posts fade more slowly than
-- notes, so an essay that gathers readers over a week isn't always beaten by whatever got three
-- reactions in its first hour. Moderators can see each post's score broken down, and take a post
-- out of the ranked feeds (Trending, Topics) quietly, which is logged like every moderation act.

-- Reads -----------------------------------------------------------------------------------------

-- A view's row gains "read": one per reader per post per day, like the view itself.
alter table public.post_view_events add column read boolean not null default false;
alter table public.posts add column read_count int not null default 0;

-- The server records a read the way it records a view (the same keyed viewer, never the author,
-- never a bot). It needs today's view first; a read without one is ignored.
create function public.record_read(p_post_id uuid, p_viewer text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.post_view_events
  set read = true
  where post_id = p_post_id and viewer = p_viewer and viewed_on = current_date and not read;
  if not found then
    return false;
  end if;
  update public.posts set read_count = read_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_read(uuid, text) from public, anon, authenticated;
grant execute on function public.record_read(uuid, text) to service_role;

-- Out of the ranked feeds -----------------------------------------------------------------------

-- A moderator's quiet switch: the post stays everywhere else (its address, the blog, Following,
-- search), only Trending and Topics leave it out. The writer isn't told.
alter table public.posts add column ranked boolean not null default true;

alter table public.moderation_actions drop constraint moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check
  check (action in (
    'hide_post', 'restore_post', 'remove_comment', 'restore_comment',
    'suspend', 'unsuspend', 'dismiss', 'auto_hide', 'unrank', 'rerank'
  ));

create function public.rank_post(p_post uuid, p_ranked boolean, p_reason text default '')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  was boolean;
begin
  perform public.require_moderator();
  select ranked into was from public.posts where id = p_post for update;
  if not found then
    raise exception 'No such post';
  end if;
  if was = p_ranked then
    return;
  end if;
  update public.posts set ranked = p_ranked where id = p_post;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values ((select auth.uid()), case when p_ranked then 'rerank' else 'unrank' end, 'post',
    p_post::text, left(coalesce(p_reason, ''), 500));
end;
$$;
revoke execute on function public.rank_post(uuid, boolean, text) from public, anon;
grant execute on function public.rank_post(uuid, boolean, text) to authenticated;

-- The formula ----------------------------------------------------------------------------------

-- Interest in a post: 1, plus views and reads with diminishing returns (a read worth twice a
-- view), plus 2 per person who reacted, 4 per person who commented, 5 per person who recommended
-- it. Named acts by other people count most; a view alone says little.
create function public.post_interest(p_views int, p_reads int, p_reactors int, p_commenters int, p_reposters int)
returns float8
language sql immutable as $$
  select 1 + ln(1 + greatest(p_views, 0)) + 2 * ln(1 + greatest(p_reads, 0))
    + 2 * p_reactors + 4 * p_commenters + 5 * p_reposters;
$$;

-- How fast a post fades: a note at full speed, a ten-minute essay at half (the writing deserves
-- the time it takes to find readers). Photo posts have few words, so they fade like notes.
create function public.fade_slowness(p_word_count int) returns float8
language sql immutable as $$
  select 1 + least(greatest(p_word_count, 0) / 220.0, 10) / 10;
$$;

-- The hours a post has been out, slowed for long posts; +2 so the first hours don't explode.
create function public.ranking_age(p_live_at timestamptz, p_word_count int) returns float8
language sql stable as $$
  select greatest(extract(epoch from (now() - p_live_at)), 0) / 3600 / public.fade_slowness(p_word_count) + 2;
$$;
-- The ranked views run as whoever reads them, so everyone needs these three.
grant execute on function public.post_interest(int, int, int, int, int) to anon, authenticated;
grant execute on function public.fade_slowness(int) to anon, authenticated;
grant execute on function public.ranking_age(timestamptz, int) to anon, authenticated;

create or replace view public.listed_posts with (security_invoker = true) as
-- (New columns at the end: a view can grow, not reorder.)
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at, p.read_count, p.ranked
from public.posts p
where public.post_is_listed(p);

-- visible_posts stands in for listed_posts in blog_posts and the like, so it grows the same way.
create or replace view public.visible_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at, p.read_count, p.ranked
from public.posts p
where public.post_is_live(p);

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
with scored as materialized (
  select l.*,
    public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters)
      / power(public.ranking_age(l.live_at, l.word_count), 1.5) as raw
  from public.listed_posts l
  cross join lateral public.post_engagement(l.id, l.author_id) e
  where l.live_at > now() - interval '30 days'
    and l.ranked
    and not public.blocked_with_me(l.author_id)
)
select s.*,
  s.raw * power(0.5, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)) as score
from scored s;
grant select on public.trending_posts to anon, authenticated;

create or replace function public.topics_feed(p_offset int default 0, p_limit int default 20)
returns table (post_id uuid, topic text, score float8)
language sql stable security invoker as $$
  with mine as (
    select tf.topic, t.position
    from public.topic_follows tf
    join public.topics t on t.slug = tf.topic
    where tf.user_id = (select auth.uid())
  ),
  -- A post in several followed topics is listed once, under the first of them.
  tagged as (
    select distinct on (pt.post_id) pt.post_id, pt.topic
    from public.post_topics pt
    join mine on mine.topic = pt.topic
    order by pt.post_id, mine.position
  ),
  scored as materialized (
    select l.id, l.author_id, tg.topic,
      public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters)
        / power(public.ranking_age(l.live_at, l.word_count), 1.3) as raw
    from tagged tg
    join public.listed_posts l on l.id = tg.post_id
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '90 days'
      and l.ranked
      and l.author_id is distinct from (select auth.uid())
      and not public.blocked_with_me(l.author_id)
  )
  select s.id, s.topic,
    (s.raw * power(0.6, least(row_number() over (partition by s.author_id order by s.raw desc) - 1, 30)))::float8
  from scored s
  order by 3 desc, s.id
  offset least(greatest(p_offset, 0), 1000)
  limit least(greatest(p_limit, 1), 50);
$$;

-- The breakdown, for moderators: Trending's top (and the posts taken out of it), each score in
-- its parts, so the formula can be watched on real posts and a ring of accounts stands out.
create function public.ranking_breakdown(p_limit int default 20)
returns table (
  post_id uuid, title text, slug text, author_id uuid, live_at timestamptz, word_count int,
  views int, reads int, reactors int, commenters int, reposters int,
  interest float8, age_hours float8, slowness float8, score float8, ranked boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_moderator();
  return query
  with scored as (
    select l.id, l.title, l.slug, l.author_id, l.live_at, l.word_count, l.view_count, l.read_count,
      e.reactors, e.commenters, e.reposters, l.ranked,
      public.post_interest(l.view_count, l.read_count, e.reactors, e.commenters, e.reposters) as interest,
      public.ranking_age(l.live_at, l.word_count) as age
    from public.listed_posts l
    cross join lateral public.post_engagement(l.id, l.author_id) e
    where l.live_at > now() - interval '30 days'
  ),
  placed as (
    select s.*, s.interest / power(s.age, 1.5) as raw from scored s
  )
  select p.id, p.title, p.slug, p.author_id, p.live_at, p.word_count, p.view_count, p.read_count,
    p.reactors, p.commenters, p.reposters, p.interest,
    (greatest(extract(epoch from (now() - p.live_at)), 0) / 3600)::float8, public.fade_slowness(p.word_count),
    p.raw * power(0.5, least(row_number() over (partition by p.author_id order by p.raw desc) - 1, 30)),
    p.ranked
  from placed p
  order by p.ranked, 15 desc
  limit least(greatest(p_limit, 1), 100);
end;
$$;
revoke execute on function public.ranking_breakdown(int) from public, anon;
grant execute on function public.ranking_breakdown(int) to authenticated;

-- ================================================================================================
-- 20261010180000_profile_links.sql
-- ================================================================================================

-- A blog's menu is its sections; where else to find the writer is a few links under the bio.
-- The one website becomes `links` (up to five web addresses, in the writer's order), and the
-- menu links, which mixed both, are gone. Nothing had reached production, so they're dropped,
-- not moved; a website already set becomes the first link.

create function public.valid_profile_links(links text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(links) <= 5
    and coalesce(bool_and(link ~ '^https?://\S+$' and char_length(link) <= 300), true)
  from unnest(links) as link;
$$;
-- The check runs as whoever saves their profile.
grant execute on function public.valid_profile_links(text[]) to authenticated;

alter table public.profiles
  add column links text[] not null default '{}'
  constraint profiles_links_valid check (public.valid_profile_links(links));

update public.profiles set links = array[website] where website is not null;

alter table public.profiles drop column website;
grant update (links) on public.profiles to authenticated;

drop table public.menu_links;

-- ================================================================================================
-- 20261011000000_invite_links.sql
-- ================================================================================================

-- Invite links (/@you/invite). Someone who joins through one asks to be your friend as their
-- account is set up, and follows you; you accept or decline it like any request, so the link
-- grants nothing by itself and can be shared anywhere. The request says how they came: its
-- notification carries {"invited": true}, and only an account in its first day can say so.

-- /@you/invite is the invite page, so no post can take that address.
alter table public.posts drop constraint posts_slug_not_reserved;
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in (
    'followers', 'following', 'friends', 'rss', 'reposts', 'recommended', 'invite'
  ));

create function public.join_by_invite(p_inviter uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  result text;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles where id = me and created_at > now() - interval '1 day'
  ) then
    raise exception 'Only a new account joins by invite' using errcode = 'P0001';
  end if;
  -- Everything a request checks (blocks, suspensions, Quire's own account) still applies.
  result := public.send_friend_request(p_inviter);
  if result = 'sent' then
    update public.notifications set data = data || jsonb_build_object('invited', true)
    where recipient_id = p_inviter and actor_id = me and kind = 'friend_request';
  end if;
  return result;
end;
$$;
revoke execute on function public.join_by_invite(uuid) from public, anon;
grant execute on function public.join_by_invite(uuid) to authenticated;

-- ================================================================================================
-- 20261011010000_post_defaults.sql
-- ================================================================================================

-- Comments and reactions are each post's own choice, on unless the writer turns them off when
-- publishing; the blog-wide switches are gone.

-- A blog that had them off: its posts keep that, each on its own.
update public.posts p set comments_enabled = false
from public.profiles b where b.id = p.author_id and not b.allow_comments;
update public.posts p set reactions_enabled = false
from public.profiles b where b.id = p.author_id and not b.allow_reactions;

create or replace function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and public.can_view_post(p, (select auth.uid()))
      and p.status <> 'draft'
      and not public.is_blocked(p.author_id, (select auth.uid()))
      and case p_kind
        when 'comment' then p.comments_enabled
        when 'reaction' then p.reactions_enabled
        else false
      end
  );
$$;

alter table public.profiles drop column allow_comments;
alter table public.profiles drop column allow_reactions;

-- ================================================================================================
-- 20261011120000_accounts_only_email.sql
-- ================================================================================================

-- Quire emails accounts only. Readers without one could follow a blog by email (an address,
-- confirmed from the inbox); that's gone, and so are the addresses it collected: nobody stays on
-- a list they can't see or manage from an account. Reading without an account is still RSS.
--
-- And an account is one that finished signing up. Asking for a sign-in code makes one on a
-- temporary handle (user-<16 hex>) before anyone has shown they own the address, so:
-- - nobody else sees it: public, a new row after asking for a code told anyone whether the
--   address already had an account, and handed out a handle to @mention;
-- - no email from Quire reaches it: a mention of that handle sent the address a daily replies
--   email, though whoever typed it in may not own it.

drop policy "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select
  using (not public.is_placeholder_handle(handle::text) or id = (select auth.uid()));

-- New posts reach followers alone.
create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
  from_quire boolean := exists (select 1 from public.profiles where id = new.author_id and official);
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and not public.is_friend(new.author_id, q.recipient_id);
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  -- Quire's own updates reach everyone through the follow it starts with: the feed and the bell,
  -- never a browser notification (marked as pushed) nor an email.
  insert into public.notifications
    (recipient_id, actor_id, kind, post_id, created_at, visible_at, pushed_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at,
    case when from_quire then now() end
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and not from_quire
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  new.announced_at := now();
  return new;
end;
$$;

-- The outbox addresses accounts again, and only accounts.
drop function public.claim_post_emails(int);
delete from public.post_email_queue where subscriber_id is not null;
alter table public.post_email_queue
  drop constraint post_email_queue_one_addressee,
  drop column subscriber_id,
  alter column recipient_id set not null;

create function public.claim_post_emails(p_limit int default 100)
returns table (
  id bigint,
  deliver boolean,
  email text,
  locale text,
  recipient_id uuid,
  post_id uuid,
  post_title text,
  post_slug text,
  post_excerpt text,
  author_id uuid,
  author_handle text,
  author_name text
)
language sql security definer set search_path = '' as $$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name, u.email::text as email, s.locale,
      c.send_after > now() - interval '2 days'
        and public.post_is_live(p)
        and public.can_view_post(p, c.recipient_id)
        and s.email_new_posts
        and u.email is not null
        and not public.is_placeholder_handle(rp.handle::text)
        and not public.is_suspended(c.recipient_id)
        and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
        and not public.is_blocked(c.recipient_id, p.author_id)
        and not public.is_blocked(p.author_id, c.recipient_id) as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.profiles rp on rp.id = c.recipient_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.recipient_id = k.recipient_id and e.delivered
          and e.sent_at > now() - interval '1 day') as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id, r.author_handle,
    nullif(r.display_name, '')
  from ranked r;
$$;
revoke execute on function public.claim_post_emails(int) from public, anon, authenticated;
grant execute on function public.claim_post_emails(int) to service_role;

create or replace function public.claim_digests(p_limit int default 50)
returns table (
  user_id uuid,
  email text,
  locale text,
  following boolean,
  trending boolean,
  since timestamptz
)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.digest_next_at from public.account_settings s
    where s.digest_next_at <= now() and (s.digest_following or s.digest_trending)
    order by s.digest_next_at
    limit least(greatest(p_limit, 1), 200)
    for update skip locked
  ),
  claimed as (
    update public.account_settings s set digest_next_at = public.next_digest_at(now())
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, s.digest_following, s.digest_trending, due.digest_next_at
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'), c.digest_following, c.digest_trending,
    greatest(c.digest_next_at - interval '7 days', now() - interval '14 days')
  from claimed c
  join auth.users u on u.id = c.user_id
  join public.profiles r on r.id = c.user_id
  where u.email is not null and not public.is_suspended(c.user_id)
    and not public.is_placeholder_handle(r.handle::text);
$$;

create or replace function public.claim_activity_emails(p_limit int default 50)
returns table (user_id uuid, email text, locale text, items jsonb)
language sql security definer set search_path = '' as $$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    join public.profiles r on r.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_placeholder_handle(r.handle::text)
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and ((s.email_activity and n.kind in ('comment', 'reply'))
            or (s.email_mentions and n.kind = 'mention'))
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since, due.email_activity,
      due.email_mentions
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and ((c.email_activity and n.kind in ('comment', 'reply'))
         or (c.email_mentions and n.kind = 'mention'))
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.can_view_post(p, c.user_id))
  from claimed c
  join auth.users u on u.id = c.user_id;
$$;

-- Stats lose the subscriber count; the addresses go.
create or replace function public.writer_stats(p_days int default 30, p_time_zone text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  span int := least(greatest(coalesce(p_days, 30), 7), 365);
  tz text := public.safe_time_zone(p_time_zone);
  -- The writer's own today, and the midnights that start each period there.
  today date := (now() at time zone tz)::date;
  since date := today - (span - 1);
  before date := today - (2 * span - 1);
  since_at timestamptz := since::timestamp at time zone tz;
  before_at timestamptz := before::timestamp at time zone tz;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', span,
    'views', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= since),
    'views_before', (select count(*) from public.post_view_events v join public.posts p on p.id = v.post_id
      where p.author_id = me and v.viewed_on >= before and v.viewed_on < since),
    'followers', (select count(*) from public.follows where followee_id = me),
    'new_followers', (select count(*) from public.follows where followee_id = me and created_at >= since_at),
    'new_followers_before', (select count(*) from public.follows
      where followee_id = me and created_at >= before_at and created_at < since_at),
    'reactions', (select count(*) from public.reactions r join public.posts p on p.id = r.post_id
      where p.author_id = me and r.user_id <> me and r.created_at >= since_at),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id
      where p.author_id = me and c.author_id <> me and c.deleted_at is null and c.created_at >= since_at),
    'reposts', (select count(*) from public.reposts rp join public.posts p on p.id = rp.post_id
      where p.author_id = me and rp.user_id <> me and rp.created_at >= since_at),
    'sources', coalesce((
      select jsonb_object_agg(x.source, x.n)
      from (
        select v.source, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since
        group by v.source
      ) x
    ), '{}'::jsonb),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', g.day::date, 'views', coalesce(v.n, 0), 'followers', coalesce(f.n, 0)) order by g.day)
      from generate_series(since, today, interval '1 day') g(day)
      left join (
        select v.viewed_on, count(*) as n from public.post_view_events v
        join public.posts p on p.id = v.post_id
        where p.author_id = me and v.viewed_on >= since group by v.viewed_on
      ) v on v.viewed_on = g.day::date
      left join (
        select (created_at at time zone tz)::date as day, count(*) as n from public.follows
        where followee_id = me and created_at >= since_at group by 1
      ) f on f.day = g.day::date
    ),
    'posts', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.views desc, t.total_views desc)
      from (
        select p.id, p.title, p.slug, p.published_at as live_at, p.view_count as total_views,
          (select count(*) from public.post_view_events v where v.post_id = p.id and v.viewed_on >= since) as views,
          (select count(*) from public.reactions r where r.post_id = p.id and r.user_id <> me) as reactions,
          (select count(*) from public.comments c where c.post_id = p.id and c.author_id <> me and c.deleted_at is null) as comments,
          (select count(*) from public.reposts rp where rp.post_id = p.id and rp.user_id <> me) as reposts
        from public.posts p
        where p.author_id = me and p.published_at is not null and p.status <> 'draft'
        order by views desc, p.view_count desc
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

drop function public.email_subscriber_count(uuid);
drop table public.email_subscribers;

-- ================================================================================================
-- 20261011130000_handles_for_good.sql
-- ================================================================================================

-- Handles, simplified. A handle can be changed once every 30 days. Every handle an account has
-- ever used stays its own for as long as the account exists and redirects to the current one:
-- old handles are never released, so there is no hold to wait out and no timer on it. When an
-- account is deleted, all its handles (current and old) rest for 30 days (longer while a
-- suspension lasts) and then anyone may take them; in the meantime their pages say the account
-- no longer exists. Mentions in comments are stored by account, not by handle text, so they
-- always show the person's current handle, and a mention of a deleted account stays "deleted
-- account" rather than pointing at whoever takes the handle later.

-- Changing a handle ------------------------------------------------------------------------

-- Only handles that were public addresses are kept: the sign-up placeholder never had a page.
delete from public.handle_history where public.is_placeholder_handle(handle::text);

create or replace function public.check_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  last_change timestamptz;
begin
  if new.handle = old.handle then
    return new; -- Unchanged, or only its capitals (handles are case-insensitive).
  end if;
  -- Placeholder-shaped handles belong to sign-up alone, so nobody can take a future account's.
  -- Retired handles belonged to a deleted account and rest for a while.
  if public.is_placeholder_handle(new.handle)
     or (public.is_reserved_handle(new.handle) and not new.official)
     or exists (select 1 from public.retired_handles r
                where r.handle = new.handle and (r.until is null or r.until > now())) then
    raise exception 'Handle reserved' using errcode = 'P0001', hint = 'handle_reserved';
  end if;
  -- An old handle stays its owner's for as long as the account exists.
  if exists (select 1 from public.handle_history h
             where h.handle = new.handle and h.profile_id <> new.id) then
    raise exception 'Handle taken' using errcode = 'P0001', hint = 'handle_taken';
  end if;
  -- Once every 30 days. Leaving the placeholder isn't recorded, so it doesn't count.
  select max(changed_at) into last_change from public.handle_history where profile_id = new.id;
  if last_change > now() - interval '30 days' then
    raise exception 'Next handle change on %', last_change + interval '30 days'
      using errcode = 'P0001', hint = 'handle_rate';
  end if;
  return new;
end;
$$;

create or replace function public.record_handle_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.handle = old.handle then
    return new;
  end if;
  -- Taking one's own old handle back: it is in use again, no longer an old one.
  delete from public.handle_history where handle = new.handle;
  -- The placeholder was never a public address: nothing to redirect from.
  if not public.is_placeholder_handle(old.handle) then
    insert into public.handle_history (handle, profile_id) values (old.handle, new.id)
    on conflict (handle) do update set profile_id = excluded.profile_id, changed_at = now();
  end if;
  return new;
end;
$$;

create or replace function public.handle_status(p_handle text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_handle !~ '^[a-z0-9_-]{3,32}$' then 'invalid'
    when public.is_placeholder_handle(p_handle) or public.is_reserved_handle(p_handle) then 'reserved'
    when exists (select 1 from public.retired_handles r
                 where r.handle = p_handle::public.citext and (r.until is null or r.until > now())) then 'reserved'
    when exists (
      select 1 from public.profiles
      where handle = p_handle::public.citext and id <> (select auth.uid())
    ) then 'taken'
    when exists (
      select 1 from public.handle_history h
      where h.handle = p_handle::public.citext and h.profile_id <> (select auth.uid())
    ) then 'taken'
    else 'available'
  end;
$$;

-- Nothing is on hold any more.
drop function public.handle_hold();

-- Deleting an account ----------------------------------------------------------------------

-- Deleting an account retires every handle it used, current and old, for 30 days: long enough
-- that links written for it don't lead to a stranger the next day, short enough that a handle
-- isn't lost with an account someone gave up. A suspension keeps them longer (delete_account
-- sets that first; the longer of the two wins). Before-delete, so the old handles are still here.
create function public.retire_handles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.retired_handles as r (handle, until)
  select h.handle, now() + interval '30 days'
  from (
    select old.handle
    union
    select handle from public.handle_history where profile_id = old.id
  ) h
  where not public.is_placeholder_handle(h.handle::text)
  on conflict (handle) do update
    set until = case when r.until is null then null else greatest(r.until, excluded.until) end;
  return old;
end;
$$;
revoke execute on function public.retire_handles() from public, anon, authenticated;

create trigger profiles_retire_handles before delete on public.profiles
  for each row execute function public.retire_handles();

create or replace function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.suspensions;
  email text;
begin
  select * into s from public.suspensions
  where profile_id = p_user and (until is null or until > now());
  if found then
    select u.email into email from auth.users u where u.id = p_user;
    if email is not null then
      insert into public.suspended_signups (email_hash, until)
      values (encode(sha256(convert_to(lower(email), 'UTF8')), 'hex'), s.until)
      on conflict (email_hash) do update set until = excluded.until;
    end if;
    -- Its handles rest until the suspension would have ended (null: for good). The profile's
    -- own trigger adds the 30 days every deletion gets and keeps whichever is longer.
    insert into public.retired_handles (handle, until)
    select h.handle, s.until
    from (
      select p.handle from public.profiles p where p.id = p_user
      union
      select handle from public.handle_history where profile_id = p_user
    ) h
    where not public.is_placeholder_handle(h.handle::text)
    on conflict (handle) do update set until = excluded.until;
  end if;
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

-- Whether this address belonged to an account that no longer exists, while its handles rest.
-- The app shows "This account no longer exists" instead of a 404 then. It tells nothing a
-- visitor couldn't see yesterday: the page was public, now it's gone.
create function public.is_retired_handle(p_handle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_handle ~ '^[a-z0-9_-]{3,32}$' and exists (
    select 1 from public.retired_handles r
    where r.handle = p_handle::public.citext and (r.until is null or r.until > now())
  );
$$;
revoke execute on function public.is_retired_handle(text) from public;
grant execute on function public.is_retired_handle(text) to anon, authenticated;

-- Mentions by account ----------------------------------------------------------------------

-- Who a comment @mentions, settled when it's written: the account behind the handle then (its
-- current or an old one; old handles stay their owner's). The app shows each under the account's
-- handle of the day and as "deleted account" once it's gone; the handle as written locates it in
-- the text. Edits settle newly written mentions only, so an old mention never moves to someone
-- who takes the handle later.
create table public.comment_mentions (
  comment_id bigint not null references public.comments (id) on delete cascade,
  handle public.citext not null,
  profile_id uuid references public.profiles (id) on delete set null,
  primary key (comment_id, handle)
);
create index comment_mentions_by_profile on public.comment_mentions (profile_id)
  where profile_id is not null;

alter table public.comment_mentions enable row level security;
create policy "mentions follow their comment" on public.comment_mentions for select
  using (exists (select 1 from public.comments c where c.id = comment_id));
grant select on public.comment_mentions to anon, authenticated;

-- The first five distinct @handles in a comment, in order, settled to accounts.
create function public.record_comment_mentions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  written public.citext[];
begin
  select coalesce(array_agg(h.handle order by h.first), '{}') into written
  from (
    select lower(m.match[1])::public.citext as handle, min(m.n) as first
    from regexp_matches(new.body, '(?:^|[^a-z0-9_@-])@([a-z0-9_-]{3,32})', 'gi')
      with ordinality as m(match, n)
    group by 1
    order by 2
    limit 5
  ) h;
  -- Mentions edited out go; those still written keep the account they meant.
  delete from public.comment_mentions where comment_id = new.id and not (handle = any (written));
  -- A handle nobody has is just text.
  insert into public.comment_mentions (comment_id, handle, profile_id)
  select new.id, settled.handle, settled.profile_id
  from (
    select w.handle, coalesce(
      (select p.id from public.profiles p where p.handle = w.handle),
      (select h.profile_id from public.handle_history h where h.handle = w.handle)) as profile_id
    from unnest(written) as w(handle)
  ) settled
  where settled.profile_id is not null
  on conflict (comment_id, handle) do nothing;
  return null;
end;
$$;
revoke execute on function public.record_comment_mentions() from public, anon, authenticated;

-- Fires before comments_notify (same event; triggers run in name order), which reads the result.
create trigger comments_mentions after insert or update of body on public.comments
  for each row execute function public.record_comment_mentions();

-- @handle in a new comment notifies that person (at most five per comment), unless they already
-- hear about it as the post's author or the person replied to.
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
    if mentioned is distinct from post_author and mentioned is distinct from parent_author then
      perform public.notify(mentioned, new.author_id, 'mention', new.post_id, new.id);
    end if;
  end loop;
  return new;
end;
$$;

-- Mentions already written, settled as they would have been today.
insert into public.comment_mentions (comment_id, handle, profile_id)
select c.id, w.handle, coalesce(p.id, hh.profile_id)
from public.comments c
cross join lateral (
  select lower(m.match[1])::public.citext as handle, min(m.n) as first
  from regexp_matches(c.body, '(?:^|[^a-z0-9_@-])@([a-z0-9_-]{3,32})', 'gi')
    with ordinality as m(match, n)
  group by 1
  order by 2
  limit 5
) w
left join public.profiles p on p.handle = w.handle
left join public.handle_history hh on hh.handle = w.handle
where c.deleted_at is null and coalesce(p.id, hh.profile_id) is not null
on conflict do nothing;

-- ================================================================================================
-- 20261011140000_release_hardening.sql
-- ================================================================================================

-- Hardening before launch, from a review of the whole surface.

-- Pending edits stay on their own post ------------------------------------------------------
-- The UPDATE grant covered every column, and the policy only asked whose row it was: a writer
-- could move their pending edit onto someone else's post. That post's writer could then never
-- save an edit (the row was taken, invisibly), and the next publish of that post would have
-- moved any photo the planted edit named between the public and private buckets
-- (settlePostImages reads pending edits with the service role). Only the words can change now,
-- and a changed row still has to belong to the writer's own post.
revoke update on public.post_drafts from authenticated;
grant update (title, content) on public.post_drafts to authenticated;

drop policy "authors change pending edits" on public.post_drafts;
create policy "authors change pending edits" on public.post_drafts for update
  using ((select auth.uid()) = author_id)
  with check (
    (select auth.uid()) = author_id
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

-- Comments go only through delete_comment ----------------------------------------------------
-- A plain DELETE was allowed too, and it took other people's replies with it (they cascade)
-- and left the moderation log's copy behind. delete_comment keeps a parent with replies as a
-- blank, forgets the text properly, and is what the app calls.
drop policy "comment authors and post authors delete comments" on public.comments;
revoke delete on public.comments from authenticated;

-- Views and reads on Friends posts count for friends ----------------------------------------
-- The app records views with the service role, which has no auth.uid(), so can_view_post said
-- no to every Friends post and their writers' stats stayed at zero. The app now says who the
-- reader is; signed out, nobody (public posts only), as before.
drop function public.record_view(uuid, text, text);
create function public.record_view(
  p_post_id uuid, p_viewer text, p_source text default 'direct', p_viewer_id uuid default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_live(p)
    and public.can_view_post(p, coalesce(p_viewer_id, (select auth.uid())))
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_view(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text, text, uuid) to service_role;

-- A read is not an edit ---------------------------------------------------------------------
-- Counting a read bumped updated_at (only views were excluded), so a read moved the post in
-- the sitemap and anything else that goes by when it last changed.
drop trigger posts_touch on public.posts;
create trigger posts_touch before update on public.posts
  for each row when (
    old.view_count is not distinct from new.view_count
    and old.read_count is not distinct from new.read_count
  )
  execute function public.touch_updated_at();

-- Sizes ------------------------------------------------------------------------------------
-- A post's text had no limit at all (the app sends at most a megabyte; the API took anything).
-- Four megabytes of JSON is far beyond any essay and keeps the search index and the checks
-- that run on every save within reason.
alter table public.posts add constraint posts_content_size
  check (pg_column_size(content) <= 4 * 1024 * 1024);
alter table public.posts add constraint posts_excerpt_check
  check (char_length(excerpt) <= 1000);
alter table public.post_drafts add constraint post_drafts_content_size
  check (pg_column_size(content) <= 4 * 1024 * 1024);

-- Handles are lower-case, whoever writes them ------------------------------------------------
-- citext compares without case, so its ~ let "MiXed" through the check; the app lowercases,
-- the API didn't have to.
alter table public.profiles drop constraint profiles_handle_check;
alter table public.profiles add constraint profiles_handle_check
  check ((handle::text) ~ '^[a-z0-9_-]{3,32}$');

-- Indexes for lookups that scanned whole tables ---------------------------------------------
-- Reports by what they're about (hiding after reports, closing them, moderators opening a post).
create index reports_by_target on public.reports (target_type, target_id);
-- A scheduled post moving or going back to drafts finds its queued emails.
create index post_email_queue_by_post on public.post_email_queue (post_id) where sent_at is null;
-- Pending edits by writer (deleting an account, the export).
create index post_drafts_by_author on public.post_drafts (author_id);
-- How many follow each topic.
create index topic_follows_by_topic on public.topic_follows (topic);
-- Digests and replies emails that are due (claim_digests, claim_activity_emails).
create index account_settings_digest_due on public.account_settings (digest_next_at)
  where digest_following or digest_trending;
create index account_settings_activity_due on public.account_settings (activity_emailed_at nulls first)
  where email_activity or email_mentions;
-- Covered by follows_by_followee_time (followee_id, created_at desc).
drop index if exists public.follows_by_followee;
