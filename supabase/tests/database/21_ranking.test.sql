-- Ranking: reads count more than views, long posts fade more slowly, one writer can't flood the
-- top, and a moderator can take a post out of the ranked feeds (logged, quietly).
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('rk-ann') as ann \gset
select tests.user('rk-ben') as ben \gset
select tests.user('rk-reader') as reader \gset
select tests.user('rk-mod') as mod \gset
insert into public.moderators (user_id, role) values (:'mod', 'moderator');

-- The parts ---------------------------------------------------------------------------------------

select ok(public.post_interest(0, 10, 0, 0, 0) > public.post_interest(10, 0, 0, 0, 0),
  'ten reads are worth more than ten views');
select ok(public.post_interest(0, 100, 0, 0, 0) < public.post_interest(0, 0, 3, 2, 1),
  'but a few people reacting, commenting and recommending outweigh a crowd of reads');
select is(public.fade_slowness(0), 1::float8, 'a note fades at full speed');
select is(public.fade_slowness(2200), 2::float8, 'a ten-minute essay at half speed');
select is(public.fade_slowness(22000), 2::float8, 'and no slower than that');

-- Reads -------------------------------------------------------------------------------------------

select tests.post(:'ann', 'rk-note') as note \gset
select tests.as_service();
select ok(not public.record_read(:'note', 'rk-viewer-0000000000000001'), 'a read needs today''s view first');
select ok(public.record_view(:'note', 'rk-viewer-0000000000000001'), 'the view');
select ok(public.record_read(:'note', 'rk-viewer-0000000000000001'), 'then the read counts');
select ok(not public.record_read(:'note', 'rk-viewer-0000000000000001'), 'once a day');
reset role;
select is((select read_count from public.posts where id = :'note'), 1, 'and the post keeps count');

-- Long posts fade more slowly ---------------------------------------------------------------------

select tests.post(:'ben', 'rk-essay') as essay \gset
update public.posts set word_count = 2200 where id = :'essay';
update public.posts set published_at = now() - interval '3 days' where id in (:'note', :'essay');
update public.posts set read_count = 0, view_count = 0 where id = :'note';
select ok((select score from public.trending_posts where id = :'essay')
  > (select score from public.trending_posts where id = :'note'),
  'three days on, an essay with the same interest outranks a note');

-- One writer, one top spot ------------------------------------------------------------------------

select tests.post(:'ann', 'rk-second') \gset
select tests.post(:'ann', 'rk-third') \gset
-- Three posts with the same interest and (nearly) the same age: the best counts in full, the next
-- half, the third a quarter.
update public.posts set published_at = now() - interval '1 day' where slug in ('rk-note', 'rk-second', 'rk-third');
update public.posts set read_count = 0, view_count = 0 where slug in ('rk-note', 'rk-second', 'rk-third');
select ok((select max(score) / min(score) from public.trending_posts where author_id = :'ann') between 3.5 and 4.5,
  'a writer''s third post counts a quarter of their best');

-- Out of the ranked feeds -------------------------------------------------------------------------

insert into public.post_topics (post_id, topic) values (:'essay', 'books');
insert into public.topic_follows (user_id, topic) values (:'reader', 'books');
select tests.as_user(:'reader');
select throws_ok(format($$select public.rank_post(%L, false)$$, :'essay'), '42501', null,
  'only moderators take a post out');
select throws_ok('select * from public.ranking_breakdown()', '42501', null, 'and only they see the breakdown');
select ok(exists (select 1 from public.trending_posts where id = :'essay'), 'the essay is in Trending');
select ok(exists (select 1 from public.topics_feed(0, 50) where post_id = :'essay'), 'and in Topics');
reset role;
select tests.as_user(:'mod');
select lives_ok(format($$select public.rank_post(%L, false, 'A ring of accounts')$$, :'essay'), 'a moderator takes it out');
select ok(exists (select 1 from public.ranking_breakdown(50) b where b.post_id = :'essay' and not b.ranked),
  'the breakdown still lists it, marked');
reset role;
select tests.as_user(:'reader');
select is((select count(*) from public.trending_posts where id = :'essay'), 0::bigint, 'gone from Trending');
select is((select count(*) from public.topics_feed(0, 50) where post_id = :'essay'), 0::bigint, 'and from Topics');
select is((select count(*) from public.listed_posts where id = :'essay'), 1::bigint, 'but still listed everywhere else');
reset role;
select tests.as_nobody();
select is((select action from public.moderation_actions where target_id = :'essay'::text order by id desc limit 1),
  'unrank', 'logged');
select is((select count(*) from public.notifications where recipient_id = :'ben' and created_at > now() - interval '1 minute'
  and kind like 'post_%'), 0::bigint, 'the writer isn''t told');
select tests.as_user(:'mod');
select lives_ok(format($$select public.rank_post(%L, true)$$, :'essay'), 'and can put it back');
reset role;
select tests.as_user(:'reader');
select ok(exists (select 1 from public.trending_posts where id = :'essay'), 'back in Trending');

select * from finish();
rollback;
