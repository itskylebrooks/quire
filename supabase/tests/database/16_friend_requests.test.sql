-- Friends are mutual: a request, accepted (or declined, quietly); friends follow each other;
-- removing a friend, unfollowing or a block ends it on both sides.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('fq-ana') as ana \gset
select tests.user('fq-ben') as ben \gset
select tests.user('fq-cal') as cal \gset

-- Ana asks Ben.
select tests.as_user(:'ana');
select is(public.send_friend_request(:'ben'), 'sent', 'a request goes out');
select ok(exists(select 1 from public.follows where follower_id = :'ana' and followee_id = :'ben'),
  'and asking follows them');
select is((select count(*) from public.friends where owner_id = :'ana'), 0::bigint, 'not friends yet');
select throws_ok(format($$select public.send_friend_request(%L)$$, :'ana'), 'P0001', null,
  'not to yourself');
select throws_ok(format($$insert into public.friends (owner_id, friend_id) values (auth.uid(), %L)$$, :'ben'),
  '42501', null, 'nobody adds a friend by hand');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ben' and actor_id = :'ana'
  and kind = 'friend_request'), 1::bigint, 'Ben is asked');
select is((select count(*) from public.notifications where recipient_id = :'ben' and actor_id = :'ana'
  and kind = 'follow'), 0::bigint, 'one entry, not two: the follow that comes with asking has none of its own');

-- Cal can't see it; Ben can.
select tests.as_user(:'cal');
select is_empty($$select * from public.friend_requests$$, 'a request is between the two of them');
reset role;
select tests.as_user(:'ben');
select results_eq($$select from_id from public.friend_requests$$, format($$values (%L::uuid)$$, :'ana'),
  'the receiver sees it');
select throws_ok(format($$select public.accept_friend_request(%L)$$, :'cal'), 'P0001', null,
  'nothing to accept from someone who didn''t ask');

-- Ben accepts: friends both ways, following each other, the request and its notification gone.
select lives_ok(format($$select public.accept_friend_request(%L)$$, :'ana'), 'Ben accepts');
reset role;
select tests.as_nobody();
-- Only this test's people: the database may hold other requests and friends.
select set_eq(format($$select owner_id || '>' || friend_id from public.friends where owner_id in (%L, %L, %L)$$, :'ana', :'ben', :'cal'),
  array[:'ana' || '>' || :'ben', :'ben' || '>' || :'ana'], 'friends, each on the other''s list');
select ok(exists(select 1 from public.follows where follower_id = :'ben' and followee_id = :'ana'),
  'accepting follows back');
select is_empty(format($$select * from public.friend_requests where from_id in (%1$L, %2$L, %3$L) or to_id in (%1$L, %2$L, %3$L)$$, :'ana', :'ben', :'cal'),
  'the request is done');
select is((select count(*) from public.notifications where recipient_id = :'ben' and kind = 'friend_request'),
  0::bigint, 'its notification goes');
select is((select count(*) from public.notifications where recipient_id = :'ana' and actor_id = :'ben'
  and kind = 'friend_accepted'), 1::bigint, 'Ana hears it was accepted');
select is((select count(*) from public.notifications where recipient_id = :'ana' and actor_id = :'ben'
  and kind = 'follow'), 0::bigint, 'and not also that Ben followed back');
select tests.as_user(:'ana');
select is(public.send_friend_request(:'ben'), 'friends', 'asking a friend again changes nothing');
reset role;
select tests.as_nobody();

-- Friends posts reach a friend both ways now.
select tests.post(:'ben', 'fq-close', 'friends') as close \gset
select tests.as_user(:'ana');
select is((select count(*) from public.get_post_by_slug(:'ben', 'fq-close')), 1::bigint,
  'a friend reads the Friends post');
reset role;
select tests.as_nobody();

-- Removing a friend ends it on both sides; both keep following.
select tests.as_user(:'ben');
delete from public.friends where friend_id = :'ana';
reset role;
select tests.as_nobody();
select is_empty(format($$select * from public.friends where owner_id in (%L, %L, %L)$$, :'ana', :'ben', :'cal'),
  'removed on both sides');
select is((select count(*) from public.follows where (follower_id = :'ana' and followee_id = :'ben')
  or (follower_id = :'ben' and followee_id = :'ana')), 2::bigint, 'the follows stay');

-- Declining is quiet; asking back is accepting.
select tests.as_user(:'cal');
select is(public.send_friend_request(:'ana'), 'sent', 'Cal asks Ana');
reset role;
select tests.as_user(:'ana');
delete from public.friend_requests where from_id = :'cal';
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'friend_request'),
  0::bigint, 'declined: the request and its notification just go');
select is((select count(*) from public.notifications where recipient_id = :'cal' and kind like 'friend%'),
  0::bigint, 'and Cal isn''t told');
select tests.as_user(:'cal');
select is(public.send_friend_request(:'ana'), 'sent', 'Cal asks again');
reset role;
select tests.as_user(:'ana');
select is(public.send_friend_request(:'cal'), 'friends', 'Ana asking Cal back is a yes');
reset role;
select tests.as_nobody();
select is((select count(*) from public.friends where owner_id in (:'ana', :'cal')), 2::bigint,
  'friends both ways');

-- Unfollowing ends a friendship; a block too, and a block refuses a new request.
select tests.as_user(:'cal');
delete from public.follows where follower_id = :'cal' and followee_id = :'ana';
reset role;
select tests.as_nobody();
select is_empty(format($$select * from public.friends where owner_id in (%L, %L, %L)$$, :'ana', :'ben', :'cal'),
  'unfollowing ends the friendship');
insert into public.blocks (blocker_id, blocked_id) values (:'ana', :'cal');
select tests.as_user(:'cal');
select throws_ok(format($$select public.send_friend_request(%L)$$, :'ana'), 'P0001', null,
  'no requests across a block');
reset role;
select tests.as_nobody();

select * from finish();
rollback;
