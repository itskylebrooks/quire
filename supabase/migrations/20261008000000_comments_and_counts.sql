-- Atomic section updates, counts computed in the database, and deletions that keep replies.

-- Sections ---------------------------------------------------------------------

-- Replace a post's sections in one statement, so a bad id cannot leave it with none.
create function public.set_post_sections(p_post_id uuid, p_section_ids uuid[]) returns void
language plpgsql security invoker as $$
begin
  if not exists (select 1 from public.posts where id = p_post_id and author_id = (select auth.uid())) then
    raise exception 'Not your post';
  end if;
  if exists (
    select 1 from unnest(p_section_ids) as s(id)
    where not exists (select 1 from public.sections where id = s.id and owner_id = (select auth.uid()))
  ) then
    raise exception 'Unknown section';
  end if;
  delete from public.post_sections where post_id = p_post_id;
  insert into public.post_sections (post_id, section_id)
  select p_post_id, id from unnest(p_section_ids) as s(id)
  on conflict do nothing;
end;
$$;

grant execute on function public.set_post_sections(uuid, uuid[]) to authenticated;

-- Counts -----------------------------------------------------------------------

-- Per-emoji totals, so readers never depend on fetching every reaction row.
create view public.reaction_counts with (security_invoker = true) as
select post_id, emoji, count(*)::int as count
from public.reactions
group by post_id, emoji;

create view public.comment_like_counts with (security_invoker = true) as
select comment_id, count(*)::int as likes
from public.comment_likes
group by comment_id;

-- Deleting comments ------------------------------------------------------------

-- A comment with replies is blanked instead of removed, so other people's replies stay.
alter table public.comments add column deleted_at timestamptz;
alter table public.comments drop constraint comments_body_check;
alter table public.comments add constraint comments_body_check
  check (deleted_at is not null or char_length(btrim(body)) between 1 and 5000);

-- Removed comments' text never reaches clients, even through the table.
create function public.delete_comment(p_comment_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  select * into c from public.comments where id = p_comment_id;
  if not found then
    return;
  end if;
  if (select auth.uid()) is distinct from c.author_id
     and not exists (select 1 from public.posts where id = c.post_id and author_id = (select auth.uid())) then
    raise exception 'Not allowed';
  end if;
  if exists (select 1 from public.comments where parent_id = c.id) then
    update public.comments set body = '', deleted_at = now() where id = c.id;
    delete from public.comment_likes where comment_id = c.id;
    delete from public.notifications where comment_id = c.id;
  else
    delete from public.comments where id = c.id;
    -- A blanked parent whose last reply just went has nothing left to show.
    delete from public.comments
    where id = c.parent_id and deleted_at is not null
      and not exists (select 1 from public.comments where parent_id = c.parent_id);
  end if;
end;
$$;

grant execute on function public.delete_comment(bigint) to authenticated;

-- Deleted comments cannot be edited back to life, replied to or liked.
create or replace function public.check_comment_parent() returns trigger
language plpgsql as $$
declare
  parent public.comments;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.comments where id = new.parent_id;
  if not found or parent.post_id <> new.post_id or parent.deleted_at is not null then
    raise exception 'A reply must be on the same post as a comment that still exists';
  end if;
  if parent.parent_id is not null then
    new.parent_id := parent.parent_id;
  end if;
  return new;
end;
$$;

drop policy "authors edit their comments" on public.comments;
create policy "authors edit their comments" on public.comments for update
  using ((select auth.uid()) = author_id and deleted_at is null)
  with check ((select auth.uid()) = author_id);

drop policy "users like as themselves" on public.comment_likes;
create policy "users like as themselves" on public.comment_likes for insert
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.comments c where c.id = comment_id and c.deleted_at is null)
  );
