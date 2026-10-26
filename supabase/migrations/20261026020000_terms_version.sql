-- Which Terms an account accepted ---------------------------------------------------------------
-- The welcome step sets the version (the date the Terms took effect); the database stamps when.
-- Accepting a newer version replaces both; a version can't be taken back. Leaving the temporary
-- sign-up handle needs it, like the age confirmation.

alter table public.profiles add column terms_version text check (terms_version ~ '^[0-9A-Za-z.-]{1,40}$');
alter table public.profiles add column terms_accepted_at timestamptz;
grant update (terms_version) on public.profiles to authenticated;

create function public.guard_terms_accepted() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.terms_version is distinct from old.terms_version then
    if new.terms_version is null then
      new.terms_version := old.terms_version;
      new.terms_accepted_at := old.terms_accepted_at;
    else
      new.terms_accepted_at := now();
    end if;
  else
    new.terms_accepted_at := old.terms_accepted_at;
  end if;
  -- Only the person themselves (the app) is asked; the dashboard, seeds and tests are not.
  if (select auth.uid()) = new.id
    and public.is_placeholder_handle(old.handle::text)
    and not public.is_placeholder_handle(new.handle::text)
    and new.terms_version is null then
    raise exception 'Accept the Terms first' using errcode = 'P0001', hint = 'terms_needed';
  end if;
  return new;
end;
$$;
create trigger profiles_terms_accepted before update on public.profiles
  for each row execute function public.guard_terms_accepted();
