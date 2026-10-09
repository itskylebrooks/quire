-- Feeds, search and suggestions: never your own posts, blocked people, Friends-only, moderated or
-- suspended content; and the reasons they give are true.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('me-mia') as me \gset
select tests.user('friend-fay') as friend \gset
select tests.user('author-al') as al \gset
select tests.user('blocked-bo') as bo \gset
select tests.user('blocker-bea') as bea \gset
select tests.user('gone-gus') as gus \gset
select tests.user('quiet-qi') as qi \gset

select tests.post(:'me', 'my-own') as mine \gset
select tests.post(:'friend', 'fay-post', 'published', 'Fay writes zebras') as fay_post \gset
select tests.post(:'al', 'al-post', 'published', 'Al writes zebras') as al_post \gset
select tests.post(:'al', 'al-hidden', 'friends', 'Al hides zebras') as al_hidden \gset
select tests.post(:'al', 'al-removed', 'published', 'Al removed zebras') as al_removed \gset
select tests.post(:'bo', 'bo-post', 'published', 'Bo writes zebras') as bo_post \gset
select tests.post(:'bea', 'bea-post', 'published', 'Bea writes zebras') as bea_post \gset
select tests.post(:'gus', 'gus-post', 'published', 'Gus writes zebras') as gus_post \gset
select tests.post(:'qi', 'qi-post', 'published', 'Qi writes zebras') as qi_post \gset
update public.posts set moderation = 'removed' where id = :'al_removed';
insert into public.suspensions (profile_id, until, reason) values (:'gus', null, 'spam');
insert into public.post_topics (post_id, topic) values (:'qi_post', 'books'), (:'al_post', 'books');

insert into public.follows (follower_id, followee_id) values (:'me', :'friend');
insert into public.blocks (blocker_id, blocked_id) values (:'me', :'bo'), (:'bea', :'me');
insert into public.topic_follows (user_id, topic) values (:'me', 'books');
insert into public.reactions (post_id, user_id, emoji) values (:'al_post', :'friend', '👍');

select tests.as_user(:'me');

-- What never appears ------------------------------------------------------------------------------

create temp table never (id uuid);
insert into never values (:'mine'), (:'al_hidden'), (:'al_removed'), (:'bo_post'), (:'bea_post'), (:'gus_post');

select is_empty($$ select post_id from public.topics_feed(0, 50) where post_id in (select id from never) $$,
  'Topics feed: never my own, Friends-only, removed, blocked (either way) or suspended authors'' posts');
select is_empty(format($$ select id from public.trending_posts where id in (select id from never) and id <> %L $$, :'mine'),
  'Trending: no Friends-only, removed, blocked or suspended authors'' posts (my own may trend)');
select is_empty($$ select p.slug from public.search_posts('zebras:*') s join public.posts p on p.id = s.id where s.id in (select id from never) $$,
  'Search: none of them either');
select is_empty($$ select l.id from public.following_feed() f join public.listed_posts l on l.id = f.post_id where l.id in (select id from never) $$,
  'Following: none of them either');
select is_empty(format($$ select profile_id from public.suggested_blogs(20) where profile_id in (%L, %L, %L, %L, %L) $$,
    :'me', :'friend', :'bo', :'bea', :'gus'),
  'Who to follow: not me, not people I follow, not blocked either way, not suspended');
select is_empty($$ select post_id from public.related_posts((select id from public.posts where slug = 'qi-post'), 12) where post_id in (select id from never) $$,
  'Read next: none of them either');
select is_empty($$ select post_id from public.topic_posts('books', 'latest') where post_id in (select id from never) $$,
  'Topic feeds: none of them either');

-- What appears, and why ------------------------------------------------------------------------------

select is((select topic from public.topics_feed(0, 50) where post_id = :'qi_post'), 'books', 'Topics feed: a post in a followed topic, naming the topic');
select is((select count(*) from public.topics_feed(1000, 20)), 0::bigint, 'the Topics feed ends at its depth instead of repeating');
select is((select reason from public.suggested_blogs(20) where profile_id = :'qi'), 'topic', 'suggests blogs writing in my topics');

reset role;
select tests.as_nobody();
insert into public.suspensions (profile_id, until, reason) values (:'friend', null, 'x');
select tests.as_user(:'me');
select is_empty($$ select 1 from public.suggested_blogs(20) where profile_id = (select id from public.profiles where handle = 'friend-fay') $$,
  'a suspended friend is not suggested');

-- Signed out ----------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok('select * from public.topics_feed()', '42501', null, 'the Topics feed needs an account');
select throws_ok('select * from public.following_feed()', '42501', null, 'Following needs an account');
select ok((select count(*) from public.trending_posts) >= 1, 'Trending works signed out');
select ok((select count(*) from public.search_posts('zebras:*')) >= 1, 'Search works signed out');
select is_empty($$ select p.id from public.search_posts('zebras:*') p join public.posts x on x.id = p.id where x.status <> 'published' or x.moderation <> 'visible' $$,
  'signed-out search shows only published, visible posts');

-- Engagement isn't self-promotion ------------------------------------------------------------------------

reset role;
select tests.as_nobody();
insert into public.reactions (post_id, user_id, emoji) values (:'qi_post', :'qi', '🔥'), (:'qi_post', :'qi', '👍');
insert into public.comments (post_id, author_id, body) values (:'qi_post', :'qi', 'Me again');
select is((select reactors + commenters + reposters from public.post_engagement(:'qi_post', :'qi')), 0,
  'an author''s own reactions and comments don''t count');

select * from finish();
rollback;
