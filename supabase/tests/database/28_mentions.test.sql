-- Mentions: the list under @ in a comment (friends first, nothing that says whose friends anyone
-- is), and who can mention me (it decides only the notification).
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('mn-writer') as writer \gset
select tests.user('mn-anna') as anna \gset
select tests.user('mn-annabel') as annabel \gset
select tests.user('mn-anouk') as anouk \gset
select tests.user('mn-ansel') as ansel \gset
select tests.user('mn-andre') as andre \gset
select tests.user('mn-anton') as anton \gset
select tests.user('mn-author') as author \gset
select tests.user('mn-team') as team \gset
update public.profiles set official = true, display_name = 'Quire' where id = :'team';
update public.profiles set display_name = 'Lena Anfield' where id = :'ansel';
insert into public.friends (owner_id, friend_id) values (:'writer', :'anna'), (:'anna', :'writer');
insert into public.follows (follower_id, followee_id) values
  (:'writer', :'anna'), (:'anna', :'writer'), (:'writer', :'annabel'), (:'writer', :'team'),
  (:'writer', :'author'), (:'writer', :'andre'), (:'writer', :'anton');
insert into public.blocks (blocker_id, blocked_id) values (:'andre', :'writer');
insert into public.suspensions (profile_id) values (:'anton');

select tests.post(:'author', 'mn-open') as open_post \gset
insert into public.comments (post_id, author_id, body) values (:'open_post', :'anouk', 'Lovely');

-- The list ---------------------------------------------------------------------------------------

select tests.as_user(:'writer');
select is(
  (select array_agg(handle) from public.mention_suggestions('mn-an', :'open_post', 10)),
  array['mn-anna', 'mn-annabel', 'mn-anouk', 'mn-ansel'],
  'friends first, then people followed, then the post''s people, then anyone else');
select is(
  (select array_agg(handle) from public.mention_suggestions('', :'open_post', 10)),
  array['mn-anna', 'mn-annabel', 'mn-author', 'mn-anouk'],
  'before anything is typed: only people close to the writer or in the conversation');
select is(
  (select array_agg(friend) from public.mention_suggestions('mn-an', :'open_post', 10)),
  array[true, false, false, false],
  'the writer''s friends are marked, for the writer');
select is(
  (select handle from public.mention_suggestions('@MN-ANSEL', :'open_post') limit 1), 'mn-ansel',
  'a handle typed out in full comes first, whatever the case or the @');
select is(
  (select handle from public.mention_suggestions('anf', null)), 'mn-ansel',
  'names count too, from the start of a word');
select is((select count(*) from public.mention_suggestions('mn-andre', null)), 0::bigint,
  'nobody blocked either way');
select is((select count(*) from public.mention_suggestions('mn-anton', null)), 0::bigint,
  'nobody suspended');
select is((select count(*) from public.mention_suggestions('mn-writer', null)), 0::bigint,
  'not the writer');
select is((select count(*) from public.mention_suggestions('', null) where handle = 'mn-team'),
  0::bigint, 'Quire''s own account isn''t offered unasked');
select is((select count(*) from public.mention_suggestions('mn-team', null)), 1::bigint,
  'but is there when typed');
select is((select count(*) from public.mention_suggestions('user-', null)), 0::bigint,
  'accounts still signing up aren''t there');
select ok((select count(*) from public.mention_suggestions('mn-', null, 100)) <= 10,
  'at most ten at a time');

-- Someone else's friends stay theirs.
select tests.as_user(:'ansel');
select is(
  (select array_agg(handle order by handle) from public.mention_suggestions('mn-an', :'open_post', 10)),
  array['mn-andre', 'mn-anna', 'mn-annabel', 'mn-anouk'],
  'for someone else, the same people');
select is(
  (select bool_or(friend) from public.mention_suggestions('mn-an', :'open_post', 10)), false,
  'and nobody learns whose friends anyone is');

select tests.as_anon();
select throws_ok($$select * from public.mention_suggestions('mn')$$, '42501', null,
  'signed-out visitors can''t ask');

-- A Friends post --------------------------------------------------------------------------------

reset role;
select tests.as_nobody();
select tests.post(:'author', 'mn-close', 'friends') as close_post \gset
insert into public.friends (owner_id, friend_id) values (:'author', :'writer'), (:'writer', :'author');
insert into public.comments (post_id, author_id, body) values (:'close_post', :'writer', 'First');

select tests.as_user(:'writer');
select ok(
  exists (select 1 from public.mention_suggestions('mn-annabel', :'close_post') where handle = 'mn-annabel'),
  'on a Friends post, people who can''t see it are still offered: leaving them out would say who the author''s friends are');

select tests.as_user(:'ansel');
select is(
  (select count(*) from public.mention_suggestions('', :'close_post') where handle = 'mn-writer'),
  0::bigint, 'and someone who can''t see the post doesn''t learn who comments on it');

-- Who can mention me ---------------------------------------------------------------------------

reset role;
select tests.as_nobody();
select is((select mentions_from from public.account_settings where user_id = :'ansel'), 'following',
  'by default, mentions from the people I follow reach me');

select tests.as_user(:'writer');
insert into public.comments (post_id, author_id, body) values (:'open_post', auth.uid(), 'Hi @mn-ansel and @mn-anna');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where kind = 'mention' and recipient_id = :'ansel'),
  0::bigint, 'a stranger''s mention doesn''t notify');
select is((select count(*) from public.notifications where kind = 'mention' and recipient_id = :'anna'),
  1::bigint, 'a friend''s does');
select is((select count(*) from public.comment_mentions cm join public.comments c on c.id = cm.comment_id
  where c.body = 'Hi @mn-ansel and @mn-anna' and cm.profile_id is not null), 2::bigint,
  'both still show as mentions in the comment');

select tests.as_user(:'ansel');
select lives_ok($$update public.account_settings set mentions_from = 'everyone' where user_id = auth.uid()$$,
  'people choose who can mention them');
select throws_ok($$update public.account_settings set mentions_from = 'friends' where user_id = auth.uid()$$,
  '23514', null, 'from three choices');
select tests.as_user(:'anna');
select lives_ok($$update public.account_settings set mentions_from = 'nobody' where user_id = auth.uid()$$,
  'nobody, too');
select tests.as_user(:'writer');
insert into public.comments (post_id, author_id, body) values (:'open_post', auth.uid(), 'Again @mn-ansel and @mn-anna');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where kind = 'mention' and recipient_id = :'ansel'),
  1::bigint, 'with everyone, a stranger''s mention notifies');
select is((select count(*) from public.notifications where kind = 'mention' and recipient_id = :'anna'),
  1::bigint, 'with nobody, not even a friend''s does');

select tests.as_user(:'anna');
select is((select count(*) from public.account_settings where mentions_from = 'everyone'), 0::bigint,
  'nobody reads someone else''s choice');

select * from finish();
rollback;
