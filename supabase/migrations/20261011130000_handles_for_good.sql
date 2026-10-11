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
