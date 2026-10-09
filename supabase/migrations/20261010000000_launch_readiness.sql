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
