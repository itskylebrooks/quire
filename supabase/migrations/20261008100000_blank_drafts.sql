-- A draft counts as blank when it has no title and either no blocks or one empty paragraph
-- (what the editor saves after everything is deleted), so emptied drafts are reused too.
alter table public.posts drop column is_blank;
alter table public.posts add column is_blank boolean generated always as (
  status = 'draft' and title = '' and (
    jsonb_array_length(content -> 'content') = 0
    or (
      jsonb_array_length(content -> 'content') = 1
      and content -> 'content' -> 0 ->> 'type' = 'paragraph'
      and coalesce(jsonb_array_length(content -> 'content' -> 0 -> 'content'), 0) = 0
    )
  )
) stored;
