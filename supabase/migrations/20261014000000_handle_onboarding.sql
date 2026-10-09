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
