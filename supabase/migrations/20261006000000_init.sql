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
