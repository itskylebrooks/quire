-- Invite links: joining through one asks the inviter to be friends (and follows them); the
-- request says how they came, and only a new account can say so. The link itself grants nothing.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('iv-host') as host \gset
-- Just joined.
select tests.user('iv-new', interval '5 minutes') as newcomer \gset
select tests.user('iv-old', interval '8 days') as old \gset
select tests.user('iv-pal', interval '5 minutes') as pal \gset
select tests.user('iv-blocker') as blocker \gset

-- A new account joins through the host's link.
select tests.as_user(:'newcomer');
select is(public.join_by_invite(:'host'), 'sent', 'joining asks the host to be friends');
select ok(exists(select 1 from public.follows where follower_id = :'newcomer' and followee_id = :'host'),
  'and follows them');
select is((select count(*) from public.friends where owner_id = :'newcomer'), 0::bigint,
  'friends only once the host accepts');
reset role;
select tests.as_nobody();
select is((select data from public.notifications where recipient_id = :'host' and actor_id = :'newcomer'
  and kind = 'friend_request'), '{"invited": true}'::jsonb, 'the request says they came by invite');

-- The host answers it like any request.
select tests.as_user(:'host');
select lives_ok(format($$select public.accept_friend_request(%L)$$, :'newcomer'), 'the host accepts');
select ok(exists(select 1 from public.friends where owner_id = :'host' and friend_id = :'newcomer'),
  'and they are friends');
reset role;

-- Only on the way in.
select tests.as_user(:'old');
select throws_ok(format($$select public.join_by_invite(%L)$$, :'host'), 'P0001',
  'Only a new account joins by invite', 'an older account asks the ordinary way');
reset role;

-- Friends already: nothing to ask.
select tests.as_user(:'newcomer');
select is(public.join_by_invite(:'host'), 'friends', 'already friends: nothing new');
reset role;

-- A block still stands.
select tests.as_user(:'blocker');
insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), :'pal');
reset role;
select tests.as_user(:'pal');
select throws_ok(format($$select public.join_by_invite(%L)$$, :'blocker'), 'P0001', null,
  'not to someone who blocked you');
select throws_ok($$select public.join_by_invite(auth.uid())$$, 'P0001', null, 'not to yourself');
reset role;

-- Signed out, nothing.
select tests.as_anon();
select throws_ok(format($$select public.join_by_invite(%L)$$, :'host'), '42501', null,
  'signed out: not allowed');
reset role;

-- 'invite' stays a reserved slug (it was the invite page's address once).
select tests.as_user(:'host');
select throws_ok($$insert into public.posts (author_id, slug, title) values (auth.uid(), 'invite', 'x')$$,
  '23514', null, 'no post is called invite');

select * from finish();
rollback;
