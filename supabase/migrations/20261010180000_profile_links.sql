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
