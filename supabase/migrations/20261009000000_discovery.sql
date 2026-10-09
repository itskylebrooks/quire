-- Discovery: full-text search, trending with paging, honest view counts, mentions in comments,
-- and post addresses reserved for blog pages.

-- Search -----------------------------------------------------------------------

-- Plain text of an editor document: every text node, in order.
create function public.doc_text(doc jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg(t #>> '{}', ' '), '')
  from jsonb_path_query(doc, 'strict $.**.text') as t;
$$;

-- What readers can find: the published title, excerpt and body. Pending edits live in
-- post_drafts and are never indexed. 'simple' keeps it language-neutral (Russian included).
alter table public.posts add column search_vector tsvector;

create function public.posts_search_vector() returns trigger
language plpgsql as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('simple', coalesce(new.excerpt, '')), 'B')
    || setweight(to_tsvector('simple', left(public.doc_text(new.content), 100000)), 'C');
  return new;
end;
$$;

create trigger posts_search before insert or update of title, excerpt, content on public.posts
  for each row execute function public.posts_search_vector();

update public.posts set title = title;

create index posts_search on public.posts using gin (search_vector);

-- Lists expose the search vector so feeds, blogs and search share one view.
create or replace view public.listed_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector
from public.posts p
where public.post_is_listed(p);

-- Trending ---------------------------------------------------------------------

-- Engagement weighted by age over the last 30 days, ordered in the database so it can page.
create view public.trending_posts with (security_invoker = true) as
select l.*,
  (l.view_count
    + 5 * (select count(*) from public.reactions r where r.post_id = l.id)
    + 8 * (select count(*) from public.comments c where c.post_id = l.id and c.deleted_at is null)
  ) / power(extract(epoch from (now() - l.live_at)) / 3600 + 2, 1.5) as score
from public.listed_posts l
where l.live_at > now() - interval '30 days';

-- Views ------------------------------------------------------------------------

-- One view per reader per post per day. The reader key is computed by the app server (the user
-- id, or a keyed hash of network details for signed-out readers) and never stored in clear.
create table public.post_view_events (
  post_id uuid not null references public.posts (id) on delete cascade,
  viewer text not null check (char_length(viewer) between 16 and 128),
  viewed_on date not null default current_date,
  primary key (post_id, viewer, viewed_on)
);

alter table public.post_view_events enable row level security;
-- No policies: only the service role (the app server) touches this table.

drop function public.record_view(uuid);

create function public.record_view(p_post_id uuid, p_viewer text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer)
  select p.id, p_viewer from public.posts p where p.id = p_post_id and public.post_is_open(p)
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;

-- Readers cannot call it directly any more; the app server does, with the service role.
revoke execute on function public.record_view(uuid, text) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text) to service_role;

-- Mentions ---------------------------------------------------------------------

-- @handle in a new comment notifies that person (at most five per comment), unless they already
-- hear about it as the post's author or the person replied to.
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post_author uuid;
  parent_author uuid;
  mentioned uuid;
begin
  select author_id into post_author from public.posts where id = new.post_id;
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    perform public.notify(parent_author, new.author_id, 'reply', new.post_id, new.id);
  end if;
  if post_author is distinct from parent_author then
    perform public.notify(post_author, new.author_id, 'comment', new.post_id, new.id);
  end if;

  for mentioned in
    select p.id
    from (
      select distinct lower(m[1]) as handle
      from regexp_matches(new.body, '(?:^|[^a-z0-9_@-])@([a-z0-9_-]{3,32})', 'gi') as m
      limit 5
    ) h
    join public.profiles p on p.handle = h.handle::public.citext
  loop
    if mentioned is distinct from post_author and mentioned is distinct from parent_author then
      perform public.notify(mentioned, new.author_id, 'mention', new.post_id, new.id);
    end if;
  end loop;
  return new;
end;
$$;

-- Reserved addresses -----------------------------------------------------------

-- /@handle/followers and /@handle/following are blog pages, so posts cannot take those slugs.
alter table public.posts add constraint posts_slug_not_reserved
  check (lower(slug) not in ('followers', 'following'));
