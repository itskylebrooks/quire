-- Secret invite links: one per account, 7 days, 20 joins, looked up by hash; replaced by a new
-- one; redeemed once the newcomer has a handle, which records who invited them.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('it-host') as host \gset
select tests.user('it-new', interval '5 minutes') as newcomer \gset
select tests.user('it-other', interval '5 minutes') as other \gset
select tests.user('it-admin') as admin \gset
insert into public.moderators (user_id, role) values (:'admin', 'admin');
-- Hashes stand in for the app's sha256 of a token.
select repeat('a', 64) as hash_a \gset
select repeat('b', 64) as hash_b \gset

-- Making a link ------------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(format('select public.set_invite_link(%L, %L)', :'hash_a', 'enc'), '42501', null,
  'signed out, no link');
select tests.as_user(:'host');
select ok((select public.set_invite_link(:'hash_a', 'enc-a') between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour'),
  'a link lasts seven days');
select is((select token_enc from public.my_invite_link()), 'enc-a', 'the owner gets the sealed token back');
select is((select uses from public.my_invite_link()), 0, 'unused');
select throws_ok('select * from public.invite_links', '42501', null, 'the table itself is closed');
reset role;

-- Looking one up ----------------------------------------------------------------------------------

select tests.as_anon();
select is(public.invite_link_inviter(:'hash_a'), :'host'::uuid, 'the invite page finds the inviter by hash, signed out');
select is(public.invite_link_inviter(:'hash_b'), null, 'an unknown hash is nobody');
reset role;

-- Redeeming ----------------------------------------------------------------------------------------

select tests.as_user(:'newcomer');
select is(public.redeem_invite(:'hash_a'), 'sent', 'a newcomer joins through it: the host is asked');
reset role;
select tests.as_nobody();
select is((select invited_by from public.profiles where id = :'newcomer'), :'host'::uuid, 'who invited them is recorded');
select is((select uses from public.invite_links where profile_id = :'host'), 1, 'and the join is counted');
select tests.as_user(:'newcomer');
select throws_ok(format('select public.redeem_invite(%L)', :'hash_b'), 'P0001', 'This invite link no longer works',
  'an unknown link is refused');
reset role;
select tests.as_user(:'host');
select throws_ok(format('select public.redeem_invite(%L)', :'hash_a'), 'P0001', 'This invite link no longer works',
  'nobody joins through their own link');
reset role;

-- The cap --------------------------------------------------------------------------------------------

update public.invite_links set uses = 20 where profile_id = :'host';
select tests.as_anon();
select is(public.invite_link_inviter(:'hash_a'), null, 'a link used twenty times is gone');
select tests.as_user(:'other');
select throws_ok(format('select public.redeem_invite(%L)', :'hash_a'), 'P0001', null, 'and can''t be redeemed');
select tests.as_user(:'host');
select is((select count(*) from public.my_invite_link()), 0::bigint, 'its owner sees none');
reset role;

-- Expiry and replacement -------------------------------------------------------------------------------

update public.invite_links set uses = 0, expires_at = now() - interval '1 minute' where profile_id = :'host';
select tests.as_anon();
select is(public.invite_link_inviter(:'hash_a'), null, 'an expired link is gone');
select tests.as_user(:'host');
select lives_ok(format('select public.set_invite_link(%L, %L)', :'hash_b', 'enc-b'), 'a new link replaces it');
select is((select token_enc from public.my_invite_link()), 'enc-b', 'the new one is the only one');
select tests.as_anon();
select is(public.invite_link_inviter(:'hash_a'), null, 'the old hash no longer works');
select is(public.invite_link_inviter(:'hash_b'), :'host'::uuid, 'the new one does');
reset role;

-- A suspended host's link stops working ---------------------------------------------------------------

select tests.as_user(:'admin');
select public.suspend_account(:'host', null, 'Spam', false, 'spam');
select tests.as_anon();
select is(public.invite_link_inviter(:'hash_b'), null, 'a suspended account''s link is gone');
select tests.as_user(:'host');
select throws_ok(format('select public.set_invite_link(%L, %L)', :'hash_a', 'x'), '42501', null, 'and they make no new one');
reset role;

select * from finish();
rollback;
