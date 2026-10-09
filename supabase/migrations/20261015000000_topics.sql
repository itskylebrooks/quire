-- Topics: a curated list (free-form tags splinter and invite spam). A post has up to three;
-- readers follow topics to shape their For you feed.

create table public.topics (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  position smallint not null default 0
);

insert into public.topics (slug, name, position) values
  ('technology', 'Technology', 1),
  ('programming', 'Programming', 2),
  ('design', 'Design', 3),
  ('science', 'Science', 4),
  ('books', 'Books', 5),
  ('writing', 'Writing', 6),
  ('culture', 'Culture', 7),
  ('film', 'Film & TV', 8),
  ('music', 'Music', 9),
  ('art', 'Art', 10),
  ('photography', 'Photography', 11),
  ('travel', 'Travel', 12),
  ('food', 'Food', 13),
  ('health', 'Health', 14),
  ('psychology', 'Psychology', 15),
  ('philosophy', 'Philosophy', 16),
  ('history', 'History', 17),
  ('society', 'Society', 18),
  ('economics', 'Economics', 19),
  ('business', 'Business', 20),
  ('education', 'Education', 21),
  ('games', 'Games', 22),
  ('sport', 'Sport', 23),
  ('nature', 'Nature', 24),
  ('life', 'Life', 25);

alter table public.topics enable row level security;
create policy "topics are public" on public.topics for select using (true);
revoke insert, update, delete on public.topics from anon, authenticated;

create table public.post_topics (
  post_id uuid not null references public.posts (id) on delete cascade,
  topic text not null references public.topics (slug) on update cascade on delete cascade,
  primary key (post_id, topic)
);

create index post_topics_by_topic on public.post_topics (topic, post_id);

alter table public.post_topics enable row level security;
create policy "topics of visible posts are public" on public.post_topics for select
  using (public.post_visible(post_id));
-- Written only through set_post_topics.
revoke insert, update, delete on public.post_topics from anon, authenticated;

create function public.set_post_topics(p_post_id uuid, p_topics text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.posts where id = p_post_id and author_id = (select auth.uid())
  ) then
    raise exception 'Not your post';
  end if;
  if coalesce(cardinality(p_topics), 0) > 3 then
    raise exception 'At most three topics';
  end if;
  if exists (
    select 1 from unnest(p_topics) as t(slug)
    where not exists (select 1 from public.topics where slug = t.slug)
  ) then
    raise exception 'Unknown topic';
  end if;
  delete from public.post_topics where post_id = p_post_id;
  insert into public.post_topics (post_id, topic)
  select p_post_id, t.slug from unnest(p_topics) as t(slug)
  on conflict do nothing;
end;
$$;

revoke execute on function public.set_post_topics(uuid, text[]) from public, anon;
grant execute on function public.set_post_topics(uuid, text[]) to authenticated;

create table public.topic_follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null references public.topics (slug) on update cascade on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic)
);

alter table public.topic_follows enable row level security;
-- What you follow shapes your feed; it's yours alone.
create policy "users see their topics" on public.topic_follows for select
  using ((select auth.uid()) = user_id);
create policy "users follow topics" on public.topic_follows for insert
  with check ((select auth.uid()) = user_id);
create policy "users unfollow topics" on public.topic_follows for delete
  using ((select auth.uid()) = user_id);
revoke insert, update on public.topic_follows from anon, authenticated;
grant insert (user_id, topic) on public.topic_follows to authenticated;

-- Public numbers per topic (counts only; who follows what stays private).
create view public.topic_stats as
select t.slug, t.name, t.position,
  (select count(*) from public.topic_follows f where f.topic = t.slug)::int as followers,
  (select count(*) from public.post_topics pt
     join public.posts p on p.id = pt.post_id
     where pt.topic = t.slug and public.post_is_listed(p))::int as posts
from public.topics t;

grant select on public.topic_stats to anon, authenticated;
