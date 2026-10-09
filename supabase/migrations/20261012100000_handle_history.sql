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
