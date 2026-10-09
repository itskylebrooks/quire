-- Imported posts remember where they came from, so the same post isn't imported twice.
alter table public.posts add column imported_from text
  check (imported_from is null or char_length(imported_from) <= 500);

create unique index posts_imported_once on public.posts (author_id, imported_from)
  where imported_from is not null;

grant insert (imported_from) on public.posts to authenticated;
