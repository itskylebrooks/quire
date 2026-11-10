-- Follows, blocks, comments, reactions, likes, reposts and notifications.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('ana') as ana \gset
select tests.user('ben') as ben \gset
select tests.user('cyd') as cy \gset
select tests.post(:'ana', 'ana-post') as post \gset
select tests.post(:'ana', 'ana-draft', 'draft') as draft \gset

-- Follows ---------------------------------------------------------------------------------------

select tests.as_user(:'ben');
select lives_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'ana'), 'ben follows ana');
select throws_ok(format($$insert into public.follows (follower_id, followee_id) values (%L, %L)$$, :'cy', :'ana'),
  '42501', null, 'nobody follows on someone else''s behalf');
select throws_ok(format($$insert into public.follows (follower_id, followee_id, created_at) values (auth.uid(), %L, now() - interval '1 year')$$, :'cy'),
  '42501', null, 'follow dates can''t be backdated');
select tests.as_anon();
select is((select count(*) from public.follows where followee_id = :'ana'), 1::bigint, 'follows are public');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'follow'), 1::bigint, 'ana hears about her new follower');

-- Notifications are private --------------------------------------------------------------------

select tests.as_user(:'cy');
select is((select count(*) from public.notifications where recipient_id = :'ana'), 0::bigint, 'nobody reads someone else''s notifications');
update public.notifications set read_at = now() where recipient_id = :'ana';
select tests.as_user(:'ana');
select is((select count(*) from public.notifications where read_at is not null), 0::bigint, 'nobody marks someone else''s notifications read');
select throws_ok(format($$insert into public.notifications (recipient_id, actor_id, kind) values (%L, auth.uid(), 'follow')$$, :'ben'),
  '42501', null, 'clients can''t send notifications');
select throws_ok($$update public.notifications set kind = 'repost'$$, '42501', null, 'only read_at can change');

-- Comments --------------------------------------------------------------------------------------

-- Mentions from anyone reach cy (by default only those from people cy follows: 28_mentions).
reset role;
select tests.as_nobody();
update public.account_settings set mentions_from = 'everyone' where user_id = :'cy';
select tests.as_user(:'ben');
select lives_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'Nice one @cyd')$$, :'post'), 'ben comments');
select id as c1 from public.comments where post_id = :'post' and author_id = :'ben' \gset
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, %L, 'forged')$$, :'post', :'cy'),
  '42501', null, 'nobody comments as someone else');
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'hi')$$, :'draft'),
  '42501', null, 'nobody comments on a draft');
select throws_ok(format($$insert into public.comments (post_id, author_id, body, created_at) values (%L, auth.uid(), 'x', now() - interval '1 year')$$, :'post'),
  '42501', null, 'comment dates can''t be set');
select throws_ok(format($$insert into public.comments (post_id, author_id, body, moderation) values (%L, auth.uid(), 'x', 'visible')$$, :'post'),
  '42501', null, 'moderation state can''t be set');
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), '   ')$$, :'post'),
  '23514', null, 'empty comments are refused');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'comment'), 1::bigint, 'ana hears about the comment');
select is((select count(*) from public.notifications where recipient_id = :'cy' and kind = 'mention'), 1::bigint, 'cy hears about the mention');
select is((select profile_id from public.comment_mentions where comment_id = :'c1'), :'cy'::uuid, 'the mention is kept by account');

select tests.as_user(:'cy');
update public.comments set body = 'edited by cy' where id = :'c1';
select lives_ok(format($$insert into public.comments (post_id, author_id, parent_id, body) values (%L, auth.uid(), %s, 'A reply')$$, :'post', :'c1'), 'cy replies');
select tests.as_user(:'ben');
select is((select body from public.comments where id = :'c1'), 'Nice one @cyd', 'nobody edits someone else''s comment');
update public.comments set body = 'Nice one, edited' where id = :'c1';
select is((select body from public.comments where id = :'c1'), 'Nice one, edited', 'the author edits their comment');
select throws_ok(format($$update public.comments set post_id = %L where id = %s$$, :'draft', :'c1'),
  '42501', null, 'a comment can''t be moved to another post');
select lives_ok(format('select public.delete_comment(%s)', :'c1'), 'the author deletes a comment that has replies');
select is((select body from public.comments where id = :'c1'), '', 'a deleted comment with replies keeps its place, without its words');
select is((select count(*) from public.comments where parent_id = :'c1'), 1::bigint, 'the replies stay');
select throws_ok(format($$insert into public.comments (post_id, author_id, parent_id, body) values (%L, auth.uid(), %s, 'late')$$, :'post', :'c1'),
  'P0001', null, 'nobody replies to a deleted comment');
select tests.as_user(:'ben');
select throws_ok(format('select public.delete_comment(%s)', (select id from public.comments where parent_id = :'c1' limit 1)),
  'P0001', null, 'nobody deletes someone else''s comment');
select tests.as_user(:'ana');
select lives_ok(format('select public.delete_comment(%s)', (select id from public.comments where parent_id = :'c1' limit 1)),
  'the post''s author may delete any comment on it');

-- Comments are each post's own choice, on unless the writer turns them off ---------------------

update public.posts set comments_enabled = false where id = :'post';
select tests.as_user(:'ben');
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'x')$$, :'post'),
  '42501', null, 'no comments when the post turns them off');
select tests.as_user(:'ana');
update public.posts set comments_enabled = true where id = :'post';
insert into public.posts (author_id, slug, title) values (auth.uid(), 'on-by-default', 'x');
select results_eq($$select comments_enabled, reactions_enabled from public.posts where slug = 'on-by-default'$$,
  $$values (true, true)$$, 'a new post starts with both on');

-- Reactions and likes ---------------------------------------------------------------------------

select tests.as_user(:'ben');
select lives_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '👍')$$, :'post'), 'ben reacts');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '👍')$$, :'post'),
  '23505', null, 'one of each emoji per person');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '👎')$$, :'post'),
  '23514', null, 'only reactions from the set (no thumbs down)');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '😡')$$, :'post'),
  '23514', null, 'only reactions from the set (no angry face)');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, %L, '🔥')$$, :'post', :'cy'),
  '42501', null, 'nobody reacts as someone else');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '👍')$$, :'draft'),
  '42501', null, 'no reactions on drafts');
select tests.as_user(:'cy');
delete from public.reactions where user_id = :'ben';
select is((select count(*) from public.reactions where user_id = :'ben'), 1::bigint, 'nobody removes someone else''s reaction');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'reaction'), 1::bigint, 'ana hears about the reaction');

-- Blocking ---------------------------------------------------------------------------------------

select tests.as_user(:'ana');
select lives_ok(format($$insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), %L)$$, :'ben'), 'ana blocks ben');
select throws_ok($$insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), auth.uid())$$, '23514', null, 'nobody blocks themselves');
select tests.as_user(:'ben');
select is((select count(*) from public.blocks), 0::bigint, 'ben can''t see that ana blocked him');
select is((select count(*) from public.follows where follower_id = :'ben' and followee_id = :'ana'), 0::bigint, 'blocking ended ben''s follow');
select is(public.blocks_me(:'ana'), true, 'ben can learn only that ana blocks him (from her side)');
select throws_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'ana'),
  '42501', null, 'ben can''t follow ana again');
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'x')$$, :'post'),
  '42501', null, 'ben can''t comment on ana''s posts');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '🔥')$$, :'post'),
  '42501', null, 'ben can''t react to ana''s posts');
select throws_ok(format($$insert into public.reposts (user_id, post_id) values (auth.uid(), %L)$$, :'post'),
  '42501', null, 'ben can''t repost ana''s posts');
select tests.as_user(:'cy');
select is(public.blocked_with_me(:'ben'), false, 'cy can only ask about her own blocks');
select throws_ok(format('select public.is_blocked(%L, %L)', :'ana', :'ben'), '42501', null,
  'nobody can ask whether two other people blocked each other');
select tests.as_user(:'ana');
select throws_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'ben'),
  '42501', null, 'ana can''t follow someone she blocked');
select is((select count(*) from public.notifications where actor_id = :'ben'), 0::bigint, 'ben''s earlier notifications to ana are gone');
delete from public.blocks where blocked_id = :'ben';

-- Reposts ----------------------------------------------------------------------------------------

select tests.as_user(:'cy');
select lives_ok(format($$insert into public.reposts (user_id, post_id, comment) values (auth.uid(), %L, 'Read this')$$, :'post'), 'cy reposts');
select throws_ok(format($$insert into public.reposts (user_id, post_id, created_at) values (auth.uid(), %L, now() - interval '1 year')$$, :'post'),
  '42501', null, 'repost dates are the database''s');
select tests.as_user(:'ana');
select throws_ok(format($$insert into public.reposts (user_id, post_id) values (auth.uid(), %L)$$, :'post'),
  '42501', null, 'nobody reposts their own post');
select is((select count(*) from public.notifications where kind = 'repost'), 1::bigint, 'ana hears about the repost');
select tests.as_user(:'cy');
delete from public.reposts where user_id = auth.uid();
select tests.as_user(:'ana');
select is((select count(*) from public.notifications where kind = 'repost'), 0::bigint, 'an undone repost takes its notification back');

-- New posts reach followers once ------------------------------------------------------------------

select tests.as_user(:'cy');
insert into public.follows (follower_id, followee_id) values (auth.uid(), :'ana');
reset role;
select tests.as_nobody();
select tests.post(:'ana', 'fresh-one') as fresh \gset
select is((select count(*) from public.notifications where recipient_id = :'cy' and kind = 'new_post' and post_id = :'fresh'), 1::bigint,
  'followers hear about a new post');
update public.posts set status = 'draft' where id = :'fresh';
update public.posts set status = 'published' where id = :'fresh';
select is((select count(*) from public.notifications where recipient_id = :'cy' and kind = 'new_post' and post_id = :'fresh'), 1::bigint,
  'only once, however often its status changes');
select tests.post(:'ana', 'later-one', 'scheduled') as later \gset
select tests.as_user(:'cy');
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'later'), 0::bigint,
  'a scheduled post''s announcement waits for its time');
reset role;
select tests.as_nobody();
update public.posts set status = 'draft', scheduled_at = null where id = :'later';
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'later'), 0::bigint,
  'taking a scheduled post back withdraws its announcement');

select * from finish();
rollback;
