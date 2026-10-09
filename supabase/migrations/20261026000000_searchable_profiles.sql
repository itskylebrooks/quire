-- One choice per writer instead of one per post: whether search engines may list their blog.
-- (AI crawlers are blocked for everyone, in robots.txt and the middleware; that isn't a setting.)

alter table public.profiles add column searchable boolean not null default true;
grant update (searchable) on public.profiles to authenticated;

alter table public.posts drop column allow_indexing;
