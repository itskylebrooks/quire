-- Reading time and "updated" dates. Both are kept by the database: word_count alongside the
-- search index, edited_at whenever a live post's title or text changes.

alter table public.posts add column word_count int not null default 0;
alter table public.posts add column edited_at timestamptz;

create or replace function public.posts_search_vector() returns trigger
language plpgsql as $$
declare
  body text := left(public.doc_text(new.content), 100000);
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('simple', coalesce(new.excerpt, '')), 'B')
    || setweight(to_tsvector('simple', body), 'C');
  new.word_count := case
    when btrim(body) = '' then 0
    else coalesce(array_length(regexp_split_to_array(btrim(body), '\s+'), 1), 0)
  end;
  return new;
end;
$$;

update public.posts set title = title;

-- A change to a post readers can already see counts as an edit; drafts and pending edits don't.
create function public.set_edited_at() returns trigger
language plpgsql as $$
begin
  if (old.status in ('published', 'hidden') or (old.status = 'scheduled' and old.scheduled_at <= now()))
     and new.status <> 'draft'
     and (new.title is distinct from old.title or new.content is distinct from old.content) then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger posts_edited_at before update of title, content on public.posts
  for each row execute function public.set_edited_at();

-- Lists carry both, so cards can show reading time.
create or replace view public.listed_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at
from public.posts p
where public.post_is_listed(p);

drop view public.trending_posts;
create view public.trending_posts with (security_invoker = true) as
select l.*,
  (l.view_count
    + 5 * (select count(*) from public.reactions r where r.post_id = l.id)
    + 8 * (select count(*) from public.comments c where c.post_id = l.id and c.deleted_at is null)
  ) / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as score
from public.listed_posts l
where l.live_at > now() - interval '30 days'
  and not exists (
    select 1 from public.blocks b
    where b.blocker_id = (select auth.uid()) and b.blocked_id = l.author_id
  );

grant select on public.trending_posts to anon, authenticated;
