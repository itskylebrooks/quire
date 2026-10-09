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
