-- Accounts: handles, profile privacy, deleting an account, and image storage.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('hana') as hana \gset
select tests.user('omar') as omar \gset

-- Profiles ------------------------------------------------------------------------------------------

select tests.as_user(:'omar');
update public.profiles set bio = 'Hacked' where id = :'hana';
select tests.as_anon();
select is((select bio from public.profiles where id = :'hana'), '', 'nobody edits someone else''s profile');
select tests.as_user(:'hana');
select throws_ok($$update public.profiles set created_at = now() - interval '5 years' where id = auth.uid()$$,
  '42501', null, 'account age can''t be faked (it unlocks higher limits)');
select throws_ok($$delete from public.profiles where id = auth.uid()$$, '42501', null, 'a profile goes only with its account');

-- Links under the bio: up to five web addresses.
select lives_ok($$update public.profiles set links = array['https://hana.blog', 'http://instagram.com/hana'] where id = auth.uid()$$,
  'a writer lists where else to find them');
select is((select links from public.profiles where id = :'hana'), array['https://hana.blog', 'http://instagram.com/hana'],
  'in the order given');
select throws_ok($$update public.profiles set links = array['https://a.example', 'https://b.example', 'https://c.example', 'https://d.example', 'https://e.example', 'https://f.example'] where id = auth.uid()$$,
  '23514', null, 'six links are too many');
select throws_ok($$update public.profiles set links = array['javascript:alert(1)'] where id = auth.uid()$$,
  '23514', null, 'only web addresses');

-- Handles ---------------------------------------------------------------------------------------------

select throws_ok($$update public.profiles set handle = 'admin' where id = auth.uid()$$, 'P0001', null, 'reserved handles are refused');
select throws_ok($$update public.profiles set handle = 'user-0123456789abcdef' where id = auth.uid()$$, 'P0001', null, 'sign-up placeholder handles are refused');
select throws_ok($$update public.profiles set handle = 'Bad Handle' where id = auth.uid()$$, '23514', null, 'handles are 3–32 of a-z, 0-9, - and _');
select throws_ok(format($$update public.profiles set handle = 'omar' where id = auth.uid()$$), '23505', null, 'a handle in use is taken');
select is(public.handle_status('admin'), 'reserved', 'handle_status: reserved');
select is(public.handle_status('omar'), 'taken', 'handle_status: taken');
select is(public.handle_status('fresh-name'), 'available', 'handle_status: available');

update public.profiles set handle = 'hana-writes' where id = auth.uid();
select tests.as_anon();
select is((select p.handle::text from public.handle_history h join public.profiles p on p.id = h.profile_id where h.handle = 'hana'),
  'hana-writes', 'an old handle points to the new one');
select tests.as_user(:'omar');
select is(public.handle_status('hana'), 'held', 'a released handle is held for its owner');
select throws_ok($$update public.profiles set handle = 'hana' where id = auth.uid()$$, 'P0001', null, 'and nobody else can take it');
select throws_ok($$insert into public.handle_history (handle, profile_id) values ('grab', auth.uid())$$, '42501', null, 'handle history is the database''s');
select tests.as_user(:'hana');
select lives_ok($$update public.profiles set handle = 'hana' where id = auth.uid()$$, 'its owner can take it back');

-- Deleting an account ---------------------------------------------------------------------------------

reset role;
select tests.as_nobody();
select tests.user('leaving-lu') as lu \gset
select tests.post(:'lu', 'lu-post') as lu_post \gset
select tests.post(:'hana', 'hana-post') as hana_post \gset
insert into public.comments (post_id, author_id, body) values (:'hana_post', :'lu', 'Lu''s answered comment') returning id as answered \gset
insert into public.comments (post_id, author_id, parent_id, body) values (:'hana_post', :'omar', :'answered', 'Omar''s reply');
insert into public.comments (post_id, author_id, body) values (:'hana_post', :'lu', 'Lu''s lonely comment') returning id as lonely \gset
insert into public.follows (follower_id, followee_id) values (:'lu', :'hana');

select tests.as_user(:'lu');
select throws_ok(format('select public.delete_account(%L)', :'lu'), '42501', null, 'accounts are deleted by the server, not by clients calling the database');
select tests.as_service();
select lives_ok(format('select public.delete_account(%L)', :'lu'), 'the server deletes an account');
reset role;
select tests.as_nobody();
select is((select count(*) from public.profiles where id = :'lu'), 0::bigint, 'the profile is gone');
select is((select count(*) from public.posts where author_id = :'lu'), 0::bigint, 'their posts are gone');
select is((select count(*) from public.follows where follower_id = :'lu'), 0::bigint, 'their follows are gone');
select is((select count(*) from public.comments where id = :'lonely'), 0::bigint, 'a comment nobody answered is gone');
select is((select body from public.comments where id = :'answered'), '', 'an answered comment stays, blank');
select is((select author_id from public.comments where id = :'answered'), null::uuid, '…and anonymous');
select is((select count(*) from public.comments where parent_id = :'answered'), 1::bigint, 'other people''s replies stay');

-- A suspended account that deletes itself can't come straight back.
select tests.user('banned-bo') as bo \gset
update public.profiles set handle = 'banned-bo' where id = :'bo';
insert into public.suspensions (profile_id, until, reason) values (:'bo', null, 'spam');
select tests.as_service();
select public.delete_account(:'bo');
reset role;
select tests.as_nobody();
select throws_ok($$insert into auth.users (id, email) values (gen_random_uuid(), 'Banned-Bo@Tests.Quire')$$,
  'P0001', null, 'its address can''t sign up again (any capitalisation)');
select tests.as_user(:'omar');
select is(public.handle_status('banned-bo'), 'reserved', 'its handle stays held');
select throws_ok('select * from public.suspended_signups', '42501', null, 'the banned list is out of reach');
select throws_ok('select * from public.retired_handles', '42501', null, 'retired handles are out of reach');

-- Image storage -------------------------------------------------------------------------------------------

select tests.as_user(:'hana');
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('images', %L, auth.uid())$$, :'hana' || '/photo.png'),
  'people upload into their own folder');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('images', %L, auth.uid())$$, :'omar' || '/photo.png'),
  '42501', null, 'nobody uploads into someone else''s folder');
-- (Deleting others' images is covered in tests/api: storage only allows deletes through its API.)
reset role;
select tests.as_nobody();
insert into public.suspensions (profile_id, until, reason) values (:'omar', null, 'x');
select tests.as_user(:'omar');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner) values ('images', %L, auth.uid())$$, :'omar' || '/photo.png'),
  '42501', null, 'suspended accounts can''t upload');
reset role;
select tests.as_nobody();

-- A new account does nothing under its temporary handle: it picks a real one first.
select gen_random_uuid() as newbie \gset
insert into auth.users (id, email) values (:'newbie', 'newbie@tests.quire');
select ok(public.is_placeholder_handle((select handle::text from public.profiles where id = :'newbie')),
  'a new account starts with a temporary handle');
select tests.as_user(:'newbie');
select throws_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'hana'),
  'P0001', 'Choose a handle first', 'it can''t follow anyone yet');
insert into public.posts (author_id, slug, title) values (auth.uid(), 'newbie-1', 'First')
  returning id as newbie_post \gset
select throws_ok(format($$update public.posts set status = 'published' where id = %L$$, :'newbie_post'),
  'P0001', 'Choose a handle first', 'a draft is fine, but it can''t go out yet');
update public.profiles set handle = 'newbie-writes', age_confirmed_at = now() where id = auth.uid();
select lives_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'hana'),
  'with a handle chosen, it can follow');
select lives_ok(format($$update public.posts set status = 'published' where id = %L$$, :'newbie_post'),
  'and publish');

select * from finish();
rollback;
