-- The fixed topic list, curated by Quire: 24 topics. Addresses stay English (/topics/tech); the
-- names are translated in the app (messages, Topics.names). Topics that left the list take their
-- tags and follows with them (local test data only).

delete from public.topics where slug not in (
  'life', 'poetry', 'stories', 'writing', 'books', 'film', 'music', 'art', 'design', 'photography',
  'culture', 'travel', 'food', 'nature', 'health', 'sport', 'learning', 'work', 'philosophy',
  'psychology', 'history', 'tech', 'languages', 'games'
);

insert into public.topics (slug, name, position) values
  ('life', 'Life', 1),
  ('poetry', 'Poetry', 2),
  ('stories', 'Stories', 3),
  ('writing', 'Writing', 4),
  ('books', 'Books', 5),
  ('film', 'Film & TV', 6),
  ('music', 'Music', 7),
  ('art', 'Art', 8),
  ('design', 'Design', 9),
  ('photography', 'Photography', 10),
  ('culture', 'Culture', 11),
  ('travel', 'Travel', 12),
  ('food', 'Food', 13),
  ('nature', 'Nature', 14),
  ('health', 'Health', 15),
  ('sport', 'Sport', 16),
  ('learning', 'Learning', 17),
  ('work', 'Work & Money', 18),
  ('philosophy', 'Philosophy', 19),
  ('psychology', 'Psychology', 20),
  ('history', 'History', 21),
  ('tech', 'Science & Tech', 22),
  ('languages', 'Languages', 23),
  ('games', 'Games', 24)
on conflict (slug) do update set name = excluded.name, position = excluded.position;
