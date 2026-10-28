-- While Quire is invite-only, the app asks whether an address has an account before it sends a
-- code (only the service role may: it would say who is on Quire), and accounts whose code was
-- never entered go after a week.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('acc-ada') as ada \gset

-- Whether an address has an account.
select tests.as_service();
select is(public.account_exists('acc-ada@tests.quire'), true, 'an address with an account');
select is(public.account_exists('  ACC-Ada@Tests.Quire '), true,
  'whatever the case and the spaces around it');
select is(public.account_exists('nobody@tests.quire'), false, 'an address without one');
reset role;
select tests.as_anon();
select throws_ok($$select public.account_exists('acc-ada@tests.quire')$$, '42501', null,
  'a visitor can''t ask who is on Quire');
reset role;
select tests.as_user(:'ada');
select throws_ok($$select public.account_exists('acc-ada@tests.quire')$$, '42501', null,
  'nor can someone signed in');
reset role;
select tests.as_nobody();

-- A code never entered, for over a week: gone, with its profile. Anything else stays.
insert into auth.users (id, email, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'stale@tests.quire', now() - interval '8 days'),
  ('00000000-0000-4000-8000-0000000000a2', 'fresh@tests.quire', now() - interval '2 days');
insert into auth.users (id, email, created_at, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000000a3', 'confirmed@tests.quire', now() - interval '30 days',
   now() - interval '30 days');
insert into auth.users (id, email, created_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000000a4', 'signed-in@tests.quire', now() - interval '30 days',
   now() - interval '29 days');
-- Made for an invited person (confirmed, and marked until the first code is entered).
insert into auth.users (id, email, created_at, email_confirmed_at, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000a5', 'invited@tests.quire', now() - interval '8 days',
   now() - interval '8 days', '{"awaiting_code": true}');

select tests.as_service();
select is(public.forget_unconfirmed_accounts(), 2,
  'two codes were never entered for over a week: an unconfirmed address and an invited one');
reset role;
select tests.as_nobody();
select is((select count(*) from auth.users where email in ('stale@tests.quire', 'invited@tests.quire')),
  0::bigint, 'both are gone');
select is((select count(*) from public.profiles where id = '00000000-0000-4000-8000-0000000000a1'),
  0::bigint, 'and so is the empty profile it was given');
select is((select count(*) from auth.users where email in
  ('fresh@tests.quire', 'confirmed@tests.quire', 'signed-in@tests.quire')), 3::bigint,
  'a code asked for this week, a confirmed account never signed in to (an old one, say) and one that signed in all stay');
select tests.as_service();
select is(public.forget_unconfirmed_accounts(), 0, 'running again changes nothing');
reset role;
select tests.as_user(:'ada');
select throws_ok('select public.forget_unconfirmed_accounts()', '42501', null,
  'only the service role forgets');
reset role;

select * from finish();
rollback;
