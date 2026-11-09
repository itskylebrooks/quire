-- Leaving the sign-up handle needs "I'm at least 16": the database keeps when it was said, and
-- it can't be backdated or taken back.
begin;
\ir ../helpers.psql
select no_plan();

-- A brand-new account, still on its temporary handle.
select gen_random_uuid() as newcomer \gset
insert into auth.users (id, email) values (:'newcomer', 'age-newcomer@tests.quire');
select ok(public.is_placeholder_handle((select handle::text from public.profiles where id = :'newcomer')),
  'a new account starts on a temporary handle');

select tests.as_user(:'newcomer');
select throws_ok($$update public.profiles set handle = 'age-newcomer' where id = auth.uid()$$,
  'P0001', 'Confirm your age first', 'no blog without confirming the age');
-- The client says yes; the date is the database's, not the one sent.
update public.profiles set age_confirmed_at = '2000-01-01' where id = auth.uid();
-- When it was said stays with the server: nobody reads it through the API, its owner included.
select throws_ok($$select age_confirmed_at from public.profiles where id = auth.uid()$$, '42501', null,
  'the confirmation''s time is not readable through the API');
reset role;
select ok((select age_confirmed_at > now() - interval '1 minute' from public.profiles where id = :'newcomer'),
  'confirmed now, whatever date was sent');
select tests.as_user(:'newcomer');
-- The Terms are accepted the same way (the version is the date they took effect).
select throws_ok($$update public.profiles set handle = 'age-newcomer' where id = auth.uid()$$,
  'P0001', 'Accept the Terms first', 'no blog without accepting the Terms either');
update public.profiles set terms_version = '2026-11-01' where id = auth.uid();
reset role;
select ok((select terms_accepted_at > now() - interval '1 minute' from public.profiles where id = :'newcomer'),
  'the database stamps when the Terms were accepted');
select tests.as_user(:'newcomer');
select lives_ok($$update public.profiles set handle = 'age-newcomer' where id = auth.uid()$$,
  'then the handle can be chosen');
update public.profiles set terms_version = null where id = auth.uid();
select is((select terms_version from public.profiles where id = auth.uid()), '2026-11-01',
  'an acceptance can''t be taken back');
update public.profiles set terms_version = '2027-01-01' where id = auth.uid();
select is((select terms_version from public.profiles where id = auth.uid()), '2027-01-01',
  'a newer version replaces it');
update public.profiles set age_confirmed_at = null where id = auth.uid();
reset role;
select isnt((select age_confirmed_at from public.profiles where id = :'newcomer'), null,
  'and the confirmation can''t be taken back');
select tests.as_user(:'newcomer');
-- Both in one go, as the welcome step does it.
reset role;
select gen_random_uuid() as second \gset
insert into auth.users (id, email) values (:'second', 'age-second@tests.quire');
select tests.as_user(:'second');
select lives_ok($$update public.profiles set handle = 'age-second', age_confirmed_at = now(), terms_version = '2026-11-01' where id = auth.uid()$$,
  'confirming, accepting and choosing a handle together works');
reset role;

select * from finish();
rollback;
