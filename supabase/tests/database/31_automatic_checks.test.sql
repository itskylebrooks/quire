-- The automatic link check (src/features/screening): what's queued, what holding does, what
-- moderators see and decide, the blocked sites, Web Risk's monthly cap, and new accounts kept out
-- of Explore and Topics.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('ac-writer') as writer \gset
select tests.user('ac-reader') as reader \gset
select tests.user('ac-mod') as mod \gset
select tests.user('ac-new', interval '1 hour') as newbie \gset
insert into public.moderators (user_id, role) values (:'mod', 'moderator');

-- What's queued -------------------------------------------------------------------------------------

select tests.post(:'writer', 'ac-draft', 'draft') as draft \gset
select is((select count(*) from public.screening_queue where target_id = :'draft'::text), 0::bigint,
  'a draft isn''t checked');
select tests.post(:'writer', 'ac-post') as post \gset
select is((select count(*) from public.screening_queue where target_type = 'post' and target_id = :'post'::text),
  1::bigint, 'a post is queued when it goes out');
delete from public.screening_queue;
update public.posts set pinned = true where id = :'post';
select is((select count(*) from public.screening_queue), 0::bigint, 'a change that isn''t its words isn''t');
update public.posts set title = 'A new title' where id = :'post';
select is((select count(*) from public.screening_queue where target_id = :'post'::text), 1::bigint,
  'new words are');

insert into public.comments (post_id, author_id, body) values (:'post', :'reader', 'See https://spam.example/deal')
returning id as comment \gset
select is((select count(*) from public.screening_queue where target_type = 'comment' and target_id = :'comment'::text),
  1::bigint, 'a comment is queued when written');
update public.profiles set links = array['https://spam.example/me'] where id = :'reader';
select is((select count(*) from public.screening_queue where target_type = 'profile' and target_id = :'reader'::text),
  1::bigint, 'a profile when its links change');

select tests.as_user(:'reader');
select throws_ok('select * from public.screening_queue', '42501', null, 'nobody reads the queue');
select throws_ok('select * from public.auto_flags', '42501', null, 'or the flags');
select throws_ok('select * from public.link_verdicts', '42501', null, 'or the kept answers');
select throws_ok('select * from public.blocked_sites', '42501', null, 'or the blocked sites');
select throws_ok(format($$select public.hold_for_review('post', %L, 'blocked_site', 'https://x.example/')$$, :'post'),
  '42501', null, 'readers can''t hold anything');
select throws_ok('select public.take_link_check(10)', '42501', null, 'or spend lookups');
select throws_ok($$select public.block_site('spam.example')$$, '42501', null, 'or block sites');
select throws_ok('select * from public.blocked_sites_list()', '42501', null, 'or see them');
reset role;
select tests.as_nobody();

-- Holding ---------------------------------------------------------------------------------------------

delete from public.screening_queue;
select tests.as_service();
select ok(public.hold_for_review('post', :'post', 'blocked_site', 'https://spam.example/deal'), 'a post is held');
select ok(not public.hold_for_review('post', :'post', 'unsafe_site', 'https://spam.example/deal'),
  'once: a second finding only adds its flag');
select ok(public.hold_for_review('comment', :'comment', 'new_account_link', 'https://spam.example/deal'),
  'a comment is held');
select ok(not public.hold_for_review('profile', :'reader', 'blocked_site', 'https://spam.example/me'),
  'a profile is only flagged');
reset role;
select tests.as_nobody();

select is((select moderation from public.posts where id = :'post'), 'pending', 'the post waits for a moderator');
select is((select moderation_rule from public.posts where id = :'post'), 'spam', 'under the spam rule');
select is((select body from public.comments where id = :'comment'), '', 'the comment''s text is put aside');
select is((select count(*) from public.auto_flags where status = 'open'), 4::bigint, 'every finding is flagged');
select is((select data ->> 'site' from public.notifications where recipient_id = :'writer' and kind = 'post_pending'),
  'spam.example', 'the writer is told which site');
select is((select data ->> 'check' from public.notifications where recipient_id = :'reader' and kind = 'comment_pending'),
  'new_account_link', 'and that it was the automatic check');
select is((select count(*) from public.notifications where recipient_id = :'writer' and kind = 'post_pending'),
  1::bigint, 'once');
select is((select count(*) from public.moderation_actions where action = 'auto_hide' and moderator_id is null),
  2::bigint, 'the log says Quire hid them');
select is((select count(*) from public.screening_queue where target_type = 'comment'), 0::bigint,
  'putting the text aside doesn''t queue the comment again');

select tests.as_anon();
select is((select count(*) from public.posts where id = :'post'), 0::bigint, 'readers don''t see a held post');
reset role;
select tests.as_nobody();

-- Moderators decide -----------------------------------------------------------------------------------

select tests.as_user(:'mod');
select is((select jsonb_array_length(flags) from public.moderation_queue() where target_id = :'post'::text),
  2, 'the queue shows the flags');
select is((select reports from public.moderation_queue() where target_id = :'post'::text), 0,
  'with no reports');
select is((select flags -> 0 ->> 'url' from public.moderation_queue() where target_id = :'reader'::text),
  'https://spam.example/me', 'and the profile''s link');
select lives_ok(format($$select public.moderate_post(%L, false, 'A fine link')$$, :'post'), 'a moderator restores the post');
select lives_ok(format($$select public.moderate_comment(%s, false)$$, :'comment'), 'and the comment');
select lives_ok(format($$select public.dismiss_reports('profile', %L)$$, :'reader'), 'and dismisses the profile');
select is((select count(*) from public.moderation_queue()), 0::bigint, 'the queue is empty');
reset role;
select tests.as_nobody();

select is((select moderation from public.posts where id = :'post'), 'visible', 'the post is back');
select is((select body from public.comments where id = :'comment'), 'See https://spam.example/deal',
  'and the comment''s words');
select is((select count(*) from public.auto_flags where status = 'open'), 0::bigint, 'the flags are closed');
select is((select count(*) from public.screening_queue where target_type in ('post', 'comment')), 0::bigint,
  'restoring doesn''t queue anything again');

select tests.as_service();
select ok(not public.hold_for_review('post', :'post', 'blocked_site', 'https://spam.example/deal'),
  'what a moderator looked at isn''t held again');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post'), 'visible', 'it stays up');

update public.posts set edited_at = now() + interval '1 second' where id = :'post';
select tests.as_service();
select ok(public.hold_for_review('post', :'post', 'blocked_site', 'https://spam.example/deal'),
  'until it changes');
reset role;
select tests.as_nobody();

-- Moderators' and Quire's own -------------------------------------------------------------------------

select tests.post(:'mod', 'ac-mod-post') as mod_post \gset
select tests.as_service();
select ok(not public.hold_for_review('post', :'mod_post', 'blocked_site', 'https://spam.example/'),
  'a moderator''s post isn''t held');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'mod_post'), 'visible', 'and stays up');

-- Blocked sites ---------------------------------------------------------------------------------------

select tests.as_user(:'mod');
select lives_ok($$select public.block_site('WWW.Spam.Example', 'Sells fake watches')$$, 'a moderator blocks a site');
select is((select domain from public.blocked_sites_list()), 'spam.example', 'kept lowercase, without www');
select is((select added_by_handle from public.blocked_sites_list()), 'ac-mod', 'with who added it');
select throws_ok($$select public.block_site('not a domain')$$, '23514', null, 'only domains');
select lives_ok($$select public.unblock_site('spam.example')$$, 'and unblocks it');
select is((select count(*) from public.blocked_sites_list()), 0::bigint, 'gone');
reset role;
select tests.as_nobody();

-- Web Risk's monthly cap ------------------------------------------------------------------------------

select tests.as_service();
select ok(public.take_link_check(2), 'a lookup within the cap');
select ok(public.take_link_check(2), 'another');
select ok(not public.take_link_check(2), 'none past it');
select ok(not public.take_link_check(0), 'a cap of 0 means no lookups');
reset role;
select tests.as_nobody();

-- New accounts wait for Explore and Topics -------------------------------------------------------------

select tests.post(:'newbie', 'ac-zebras-new', 'published', 'Zebras at dawn') as new_post \gset
select tests.post(:'writer', 'ac-zebras-old', 'published', 'Zebras at dusk') as old_post \gset
insert into public.post_topics (post_id, topic) values (:'new_post', 'books'), (:'old_post', 'books');
select tests.as_anon();
select ok(public.is_settled(:'writer'), 'a month-old account is settled');
select ok(not public.is_settled(:'newbie'), 'an hour-old one isn''t');
select is_empty(format($$ select id from public.search_posts('zebras:*') where id = %L $$, :'new_post'),
  'a new account''s post isn''t in search');
select isnt_empty(format($$ select id from public.search_posts('zebras:*') where id = %L $$, :'old_post'),
  'a settled one''s is');
select is_empty(format($$ select post_id from public.topic_posts('books', 'latest') where post_id = %L $$, :'new_post'),
  'nor in its topic');
select isnt_empty(format($$ select id from public.listed_posts where id = %L $$, :'new_post'),
  'but it''s listed: on the blog and in followers'' feeds');
reset role;
select tests.as_nobody();
select tests.as_user(:'mod');
select is_empty(format($$ select post_id from public.ranking_breakdown(100) where post_id = %L $$, :'new_post'),
  'nor on the moderators'' Ranking tab');
select isnt_empty(format($$ select post_id from public.ranking_breakdown(100) where post_id = %L $$, :'old_post'),
  'which shows what Trending ranks');
reset role;
select tests.as_nobody();
update public.profiles set created_at = now() - interval '4 days' where id = :'newbie';
select tests.as_anon();
select isnt_empty(format($$ select post_id from public.topic_posts('books', 'latest') where post_id = %L $$, :'new_post'),
  'after three days it is');

select * from finish();
rollback;
