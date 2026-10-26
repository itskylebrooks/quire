-- Quire's own account: made from the dashboard, followed by every account from its first handle,
-- unfollowable, never emailing or pushing, nobody's friend, never suggested, and impossible to
-- pass for.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('of-early') as early \gset
select tests.user('of-team') as team \gset

-- Making it -------------------------------------------------------------------------------------

select tests.as_user(:'team');
select throws_ok(format($$select public.make_official(%L)$$, :'team'), '42501', null,
  'nobody makes themselves official');
select throws_ok($$update public.profiles set official = true where id = auth.uid()$$, '42501', null,
  'not even by hand');
select throws_ok($$update public.profiles set handle = 'quire' where id = auth.uid()$$, 'P0001', 'Handle reserved',
  'and @quire is reserved');
reset role;
select tests.as_service();
select lives_ok(format($$select public.make_official(%L)$$, :'team'), 'the dashboard makes an account official');
reset role;
select tests.as_nobody();
select is((select handle::text from public.profiles where id = :'team'), 'quire', 'as @quire');
select ok(exists (select 1 from public.follows where follower_id = :'early' and followee_id = :'team'),
  'every account already there follows it');

-- Handles that could pass for it ---------------------------------------------------------------

select ok(public.is_reserved_handle('quire-team'), 'quire-team is reserved');
select ok(public.is_reserved_handle('the_quire'), 'the_quire too');
select ok(public.is_reserved_handle('QuireHQ'), 'and QuireHQ');
select ok(not public.is_reserved_handle('esquire'), 'but not esquire');
select ok(not public.is_reserved_handle('acquired-taste'), 'nor acquired-taste');

-- A new account follows it as it picks a handle ------------------------------------------------

select gen_random_uuid() as newcomer \gset
insert into auth.users (id, email) values (:'newcomer', 'of-newcomer@tests.quire');
select tests.as_user(:'newcomer');
update public.profiles set handle = 'of-newcomer', age_confirmed_at = now(), terms_version = '2026-11-01' where id = auth.uid();
select ok(exists (select 1 from public.follows where follower_id = auth.uid() and followee_id = :'team'),
  'a new account follows Quire once it has a handle');
select lives_ok(format($$delete from public.follows where follower_id = auth.uid() and followee_id = %L$$, :'team'),
  'and can unfollow it');
select is((select count(*) from public.follows where follower_id = auth.uid()), 0::bigint, 'gone');
select throws_ok(format($$select public.send_friend_request(%L)$$, :'team'), 'P0001', 'Not with Quire',
  'Quire is nobody''s friend');
select is((select count(*) from public.suggested_blogs(20) where profile_id = :'team'), 0::bigint,
  'and never a suggestion');
reset role;

-- Its posts: the feed and the bell, no email, no push ------------------------------------------

select tests.post(:'team', 'of-update') as update_post \gset
select tests.as_nobody();
select ok(exists (select 1 from public.notifications where kind = 'new_post' and post_id = :'update_post'
  and recipient_id = :'early'), 'followers hear about an update in the bell');
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'update_post'
  and pushed_at is null), 0::bigint, 'but no browser notification goes out');
select is((select count(*) from public.post_email_queue where post_id = :'update_post' and recipient_id is not null),
  0::bigint, 'and no email to followers');
-- Anyone else's new post still emails and pushes as before.
select tests.post(:'early', 'of-ordinary') as ordinary \gset
insert into public.follows (follower_id, followee_id) values (:'team', :'early');
select tests.post(:'early', 'of-ordinary-2') as ordinary2 \gset
select ok(exists (select 1 from public.notifications where post_id = :'ordinary2' and pushed_at is null),
  'other writers'' posts are still pushed');

select * from finish();
rollback;
