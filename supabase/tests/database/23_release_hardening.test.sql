-- Hardening before launch (migration 20261011140000): a pending edit stays on its own post,
-- comments leave only through delete_comment, views on Friends posts count for friends, a read
-- is not an edit, handles are lower-case however they arrive, and a post has a size.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('hard-writer') as writer \gset
select tests.user('hard-other') as other \gset
select tests.user('hard-friend') as friend \gset
select tests.post(:'writer', 'hard-own') as own \gset
select tests.post(:'other', 'hard-theirs') as theirs \gset
select tests.post(:'writer', 'hard-close', 'friends') as close_post \gset
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');

-- Pending edits --------------------------------------------------------------------------
select tests.as_user(:'writer');
insert into public.post_drafts (post_id, author_id, title, content)
values (:'own', :'writer', 'Edited', '{"type":"doc","content":[{"type":"paragraph"}]}');
select lives_ok(format($$update public.post_drafts set title = 'Edited again' where post_id = %L$$, :'own'),
  'the writer changes the words of their pending edit');
select throws_ok(format($$update public.post_drafts set post_id = %L where post_id = %L$$, :'theirs', :'own'),
  '42501', null, 'a pending edit can''t be moved onto someone else''s post');
select throws_ok(format($$update public.post_drafts set author_id = %L where post_id = %L$$, :'other', :'own'),
  '42501', null, 'nor given to someone else');
select is((select title from public.post_drafts where post_id = :'own'), 'Edited again',
  'the edit is where it was');
reset role;

-- Comments --------------------------------------------------------------------------------
select tests.as_user(:'other');
insert into public.comments (post_id, author_id, body) values (:'own', :'other', 'A thought.')
  returning id as parent \gset
reset role;
select tests.as_user(:'writer');
insert into public.comments (post_id, author_id, body, parent_id) values (:'own', :'writer', 'A reply.', :'parent')
  returning id as reply \gset
reset role;
select tests.as_user(:'other');
select throws_ok(format($$delete from public.comments where id = %L$$, :'parent'),
  '42501', null, 'a comment can''t be deleted straight from the table');
select lives_ok(format($$select public.delete_comment(%L)$$, :'parent'),
  'delete_comment is the way');
select is((select deleted_at is not null from public.comments where id = :'parent'), true,
  'a parent with replies stays as a blank');
select is((select count(*) from public.comments where id = :'reply'), 1::bigint,
  'and the reply is still there');
reset role;

-- Views on Friends posts --------------------------------------------------------------------
select tests.as_service();
select ok(not public.record_view(:'close_post', 'hard-viewer-00000000001', 'direct', null),
  'signed out, a Friends post has no view to count');
select ok(not public.record_view(:'close_post', 'hard-viewer-00000000002', 'direct', :'other'),
  'nor for someone who isn''t a friend');
select ok(public.record_view(:'close_post', 'hard-viewer-00000000003', 'direct', :'friend'),
  'a friend''s view counts');
select ok(public.record_read(:'close_post', 'hard-viewer-00000000003'), 'and so does their read');
select is((select view_count from public.posts where id = :'close_post'), 1, 'one view');
select ok(public.record_view(:'own', 'hard-viewer-00000000004', 'direct', null),
  'a public post counts signed-out readers as before');

-- A read is not an edit -----------------------------------------------------------------------
select updated_at as before_reads from public.posts where id = :'own' \gset
select ok(public.record_view(:'own', 'hard-viewer-00000000005'), 'a view');
select ok(public.record_read(:'own', 'hard-viewer-00000000005'), 'a read');
select is((select updated_at from public.posts where id = :'own'), :'before_reads'::timestamptz,
  'neither changes when the post was last edited');
reset role;
select tests.as_nobody();

-- Handles and sizes ---------------------------------------------------------------------------
select tests.as_user(:'writer');
select throws_ok($$update public.profiles set handle = 'Hard-Writer' where id = auth.uid()$$,
  '23514', null, 'a handle with capitals is refused, whoever sends it');
select throws_ok(format($$update public.posts set excerpt = repeat('x', 1001) where id = %L$$, :'own'),
  '23514', null, 'an excerpt has a length');
select throws_ok(format($$update public.posts set content = jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', repeat('x', 5 * 1024 * 1024)))))) where id = %L$$, :'own'),
  '23514', null, 'and a post has a size');
reset role;

select * from finish();
rollback;
