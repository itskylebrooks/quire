-- Photos among friends: cards bring each post's reactions, the reader's own marked, only to
-- those who may see the post; and a writer's photos can go straight to the private bucket, into
-- their own folder alone, where nobody reads them through the API.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('pf-writer') as writer \gset
select tests.user('pf-friend') as friend \gset
select tests.user('pf-stranger') as stranger \gset
insert into public.follows (follower_id, followee_id) values (:'friend', :'writer'), (:'writer', :'friend');
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');
select tests.post(:'writer', 'pf-open', 'published', 'Open') as open_post \gset
select tests.post(:'writer', 'pf-close', 'friends', 'Close') as close_post \gset
insert into public.reactions (post_id, user_id, emoji) values
  (:'open_post', :'friend', '👍'), (:'open_post', :'stranger', '👍'), (:'open_post', :'stranger', '🔥'),
  (:'close_post', :'friend', '❤️');

-- Reactions on cards ----------------------------------------------------------------------------

select tests.as_user(:'stranger');
select is((select reactions from public.post_media(array[:'open_post'::uuid])),
  '[{"emoji": "👍", "count": 2, "mine": true}, {"emoji": "🔥", "count": 1, "mine": true}]'::jsonb,
  'a card''s reactions by emoji, the most used first, the reader''s own marked');
select is((select count(*) from public.post_media(array[:'close_post'::uuid])), 0::bigint,
  'a Friends post brings nothing, its reactions included, to someone not on the list');

select tests.as_user(:'friend');
select is((select reactions from public.post_media(array[:'open_post'::uuid])),
  '[{"emoji": "👍", "count": 2, "mine": true}, {"emoji": "🔥", "count": 1, "mine": false}]'::jsonb,
  'only what the reader sent is theirs');
select is((select reactions from public.post_media(array[:'close_post'::uuid])),
  '[{"emoji": "❤️", "count": 1, "mine": true}]'::jsonb,
  'a friend gets a Friends post''s reactions');

select tests.as_anon();
select is((select reactions from public.post_media(array[:'open_post'::uuid])),
  '[{"emoji": "👍", "count": 2, "mine": false}, {"emoji": "🔥", "count": 1, "mine": false}]'::jsonb,
  'signed out, the counts and nothing marked');

reset role;
select tests.as_nobody();
update public.posts set reactions_enabled = false where id = :'open_post';
select tests.as_user(:'friend');
select is((select row(reactions_enabled, reactions)::text from public.post_media(array[:'open_post'::uuid])),
  '(f,)', 'with reactions off, a card has none to show');
select is((select comments_enabled from public.post_media(array[:'open_post'::uuid])), true,
  'and it says whether the post takes comments');

-- Private photos from the start -----------------------------------------------------------------

select tests.as_user(:'writer');
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('post-images', %L, auth.uid())$$, :'writer' || '/close.jpg'),
  'a writer uploads a Friends post''s photo straight into the private bucket');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('post-images', %L, auth.uid())$$, :'friend' || '/planted.jpg'),
  '42501', null, 'only into their own folder');
select is((select count(*) from storage.objects where bucket_id = 'post-images'), 0::bigint,
  'and not even the writer reads the bucket through the API: photos are served by the app');
select tests.as_user(:'friend');
select is((select count(*) from storage.objects where bucket_id = 'post-images'), 0::bigint,
  'nor anyone else');
reset role;
select tests.as_nobody();
insert into public.suspensions (profile_id, until, reason) values (:'writer', null, 'x');
select tests.as_user(:'writer');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('post-images', %L, auth.uid())$$, :'writer' || '/later.jpg'),
  '42501', null, 'suspended accounts can''t upload there either');
reset role;
select tests.as_nobody();

select * from finish();
rollback;
