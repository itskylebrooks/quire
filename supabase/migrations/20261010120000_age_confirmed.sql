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
