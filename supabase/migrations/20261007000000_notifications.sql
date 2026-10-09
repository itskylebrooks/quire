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
