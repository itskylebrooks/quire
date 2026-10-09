-- Follow lists: on your own, friends first, then mutual follows, then the rest; on someone
-- else's, people you follow first. Nobody else ever learns who is on your friends list.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('fl-owner') as owner \gset
select tests.user('fl-friend') as friend \gset
select tests.user('fl-mutual') as mutual \gset
select tests.user('fl-newest') as newest \gset
select tests.user('fl-reader') as reader \gset

-- Three followers of the owner, the newest last; the owner follows one back and lists another
-- as a friend. The reader follows the newest one.
insert into public.follows (follower_id, followee_id, created_at) values
  (:'friend', :'owner', now() - interval '3 days'),
  (:'mutual', :'owner', now() - interval '2 days'),
  (:'newest', :'owner', now() - interval '1 day'),
  (:'owner', :'mutual', now()),
  (:'reader', :'newest', now());
insert into public.friends (owner_id, friend_id) values (:'owner', :'friend');

select tests.as_user(:'owner');
select results_eq(
  format($$select profile_id, friend from public.follow_list(%L, 'followers')$$, :'owner'),
  format($$values (%L::uuid, true), (%L::uuid, false), (%L::uuid, false)$$, :'friend', :'mutual', :'newest'),
  'your own followers: friends, then people you follow back, then the newest of the rest');
select results_eq(
  format($$select profile_id from public.follow_list(%L, 'followers', '%%mutual%%')$$, :'owner'),
  format($$values (%L::uuid)$$, :'mutual'),
  'a search narrows the list by handle or name');
select results_eq(
  format($$select profile_id from public.follow_list(%L, 'followers', null, 1, 1)$$, :'owner'),
  format($$values (%L::uuid)$$, :'mutual'),
  'pages follow the same order');
reset role;
select tests.as_nobody();

select tests.as_user(:'reader');
select results_eq(
  format($$select profile_id, friend from public.follow_list(%L, 'followers')$$, :'owner'),
  format($$values (%L::uuid, false), (%L::uuid, false), (%L::uuid, false)$$, :'newest', :'mutual', :'friend'),
  'someone else''s followers: people you follow first, and no friends marked');
reset role;
select tests.as_nobody();

select tests.as_anon();
select results_eq(
  format($$select profile_id from public.follow_list(%L, 'followers')$$, :'owner'),
  format($$values (%L::uuid), (%L::uuid), (%L::uuid)$$, :'newest', :'mutual', :'friend'),
  'signed out: newest first');
reset role;
select tests.as_nobody();

-- Someone else following you shows "Follows you" on any list.
select tests.as_user(:'mutual');
select results_eq(
  format($$select follows_you from public.follow_list(%L, 'followers') where profile_id = %L$$, :'owner', :'friend'),
  $$values (false)$$, 'no mark for someone who doesn''t follow you');
reset role;
select tests.as_nobody();
select tests.as_user(:'owner');
select results_eq(
  format($$select follows_you from public.follow_list(%L, 'following') where profile_id = %L$$, :'owner', :'mutual'),
  $$values (true)$$, 'on your own Following, the people who follow you back are marked');
reset role;
select tests.as_nobody();

-- Private lists: others see the numbers, not who.
update public.profiles set show_follows = false where id = :'owner';
select tests.as_user(:'reader');
select is_empty(format($$select * from public.follow_list(%L, 'followers')$$, :'owner'),
  'someone else gets nothing from private lists');
select is_empty(format($$select * from public.follows where followee_id = %L or follower_id = %L$$, :'owner', :'owner'),
  'nor from the follows themselves');
select results_eq(format($$select followers, following from public.profile_stats where id = %L$$, :'owner'),
  $$values (3::bigint, 1::bigint)$$, 'the counts stay public');
select ok(exists(select 1 from public.follows where follower_id = :'reader'),
  'your own follows are always yours to see');
reset role;
select tests.as_nobody();
select tests.as_anon();
select is_empty(format($$select * from public.follow_list(%L, 'following')$$, :'owner'),
  'signed out too');
reset role;
select tests.as_nobody();
select tests.as_user(:'owner');
select is(
  (select count(*) from public.follow_list(:'owner', 'followers')), 3::bigint,
  'the owner still sees their own lists');
reset role;
select tests.as_nobody();
select tests.as_user(:'friend');
select ok(
  exists(select 1 from public.follows where follower_id = :'friend' and followee_id = :'owner'),
  'and each follower sees their own follow');
reset role;
select tests.as_nobody();

select * from finish();
rollback;
