-- Posts: who can read what, what clients may write, and what only the database decides.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('writer') as writer \gset
select tests.user('reader') as reader \gset
select tests.post(:'writer', 'pub-post') as pub \gset
select tests.post(:'writer', 'draft-post', 'draft') as draft \gset
select tests.post(:'writer', 'friends-post', 'friends') as friends_post \gset
select tests.post(:'writer', 'sched-post', 'scheduled') as sched \gset
insert into public.post_drafts (post_id, author_id, title, content)
values (:'pub', :'writer', 'Secret new title', '{"type":"doc","content":[]}');

-- Reading -----------------------------------------------------------------------------------

select tests.as_anon();
select set_eq(format($$select slug from public.posts where author_id = %L$$, :'writer'),
  array['pub-post'], 'signed out: only the published post can be read from the table');
select set_eq(format($$select slug from public.listed_posts where author_id = %L$$, :'writer'),
  array['pub-post'], 'signed out: only the published post is listed');
select is((select count(*) from public.get_post_by_slug(:'writer', 'friends-post')), 0::bigint,
  'signed out: a Friends post doesn''t open, even by its address');
select is((select count(*) from public.get_post_by_slug(:'writer', 'draft-post')), 0::bigint,
  'signed out: a draft never opens');
select is((select count(*) from public.get_post_by_slug(:'writer', 'sched-post')), 0::bigint,
  'signed out: a scheduled post does not open before its time');
select throws_ok('select * from public.post_drafts', '42501', null,
  'signed out: pending edits are out of reach');

select tests.as_user(:'reader');
select set_eq(format($$select slug from public.posts where author_id = %L$$, :'writer'),
  array['pub-post'], 'another reader: drafts, Friends and scheduled posts are not in the table');
select is((select count(*) from public.post_drafts), 0::bigint,
  'another reader: someone else''s pending edits are invisible');
select is((select count(*) from public.get_post_by_slug(:'writer', 'draft-post')), 0::bigint,
  'another reader: a draft never opens by link');

select tests.as_user(:'writer');
select set_eq(format($$select slug from public.posts where author_id = %L$$, :'writer'),
  array['pub-post', 'draft-post', 'friends-post', 'sched-post'], 'the author sees all their posts');
select is((select title from public.post_drafts where post_id = :'pub'), 'Secret new title',
  'the author sees their pending edits');
select is((select count(*) from public.get_post_by_slug(:'writer', 'draft-post')), 1::bigint,
  'the author opens their own draft');

-- What clients may write ------------------------------------------------------------------------

select throws_ok(format($$insert into public.posts (author_id, slug, title) values (%L, 'forged', 'x')$$, :'reader'),
  '42501', null, 'nobody creates posts for someone else');
select throws_ok($$insert into public.posts (author_id, slug, title, status) values (auth.uid(), 'x2', 'x', 'published')$$,
  '42501', null, 'a post can''t be inserted already published (status is set by updating)');
select throws_ok($$insert into public.posts (author_id, slug, title, published_at) values (auth.uid(), 'x3', 'x', now())$$,
  '42501', null, 'publish dates are the database''s');
select throws_ok(format($$update public.posts set view_count = 999 where id = %L$$, :'pub'),
  '42501', null, 'view counts are the database''s');
select throws_ok(format($$update public.posts set published_at = now() - interval '1 year' where id = %L$$, :'pub'),
  '42501', null, 'publish dates can''t be backdated');
select throws_ok(format($$update public.posts set moderation = 'visible' where id = %L$$, :'pub'),
  '42501', null, 'moderation state is the moderators''');
select throws_ok(format($$update public.posts set edited_at = null where id = %L$$, :'pub'),
  '42501', null, 'the "updated" date is the database''s');
select throws_ok(format($$update public.posts set author_id = %L where id = %L$$, :'reader', :'pub'),
  '42501', null, 'a post can''t be handed to someone else');
select throws_ok(format($$update public.posts set word_count = 0 where id = %L$$, :'pub'),
  '42501', null, 'word counts are the database''s');

select tests.as_user(:'reader');
update public.posts set title = 'Hacked' where id = :'pub';
delete from public.posts where id = :'pub';
update public.post_drafts set title = 'Hacked' where post_id = :'pub';
reset role;
select tests.as_nobody();
select is((select title from public.posts where id = :'pub'), 'A post',
  'another reader''s update of a post changes nothing');
select is((select count(*) from public.posts where id = :'pub'), 1::bigint,
  'another reader can''t delete a post');
select is((select title from public.post_drafts where post_id = :'pub'), 'Secret new title',
  'another reader can''t touch pending edits');

-- What the database decides -----------------------------------------------------------------------

select tests.as_user(:'writer');
update public.posts set status = 'published' where id = :'draft';
reset role;
select tests.as_nobody();
select ok((select published_at between now() - interval '1 minute' and now() from public.posts where id = :'draft'),
  'publishing stamps the publish date');
select is((select edited_at from public.posts where id = :'draft'), null::timestamptz,
  'first publishing is not an edit');
select ok((select word_count > 0 from public.posts where id = :'pub'), 'word counts are kept');

select tests.as_user(:'writer');
update public.posts set title = 'A better title' where id = :'pub';
update public.posts set title = 'Still a draft' where id = :'draft' and status = 'draft';
reset role;
select tests.as_nobody();
select isnt((select edited_at from public.posts where id = :'pub'), null::timestamptz,
  'changing a live post''s title marks it updated');

select tests.as_user(:'writer');
select throws_ok(format($$update public.posts set status = 'scheduled', scheduled_at = now() - interval '1 hour' where id = %L$$, :'friends_post'),
  'P0001', null, 'a schedule must be in the future');
select throws_ok($$insert into public.posts (author_id, slug, title) values (auth.uid(), 'rss', 'x')$$,
  '23514', null, 'post addresses can''t take reserved blog paths (rss)');
select throws_ok($$insert into public.posts (author_id, slug, title) values (auth.uid(), 'reposts', 'x')$$,
  '23514', null, 'post addresses can''t take reserved blog paths (reposts)');
select throws_ok($$insert into public.posts (author_id, slug, title) values (auth.uid(), 'friends', 'x')$$,
  '23514', null, 'post addresses can''t take reserved blog paths (friends)');
select throws_ok($$insert into public.posts (author_id, slug, title) values (auth.uid(), 'bad slug!', 'x')$$,
  '23514', null, 'post addresses are letters, digits, - and _');

-- Sections and topics ---------------------------------------------------------------------------

insert into public.sections (owner_id, slug, title, position) values (auth.uid(), 'walks', 'Walks', 0);
select id as walks from public.sections where slug = 'walks' and owner_id = :'writer' \gset
select tests.as_user(:'reader');
insert into public.sections (owner_id, slug, title, position) values (auth.uid(), 'mine', 'Mine', 0);
select id as reader_section from public.sections where slug = 'mine' and owner_id = :'reader' \gset
select throws_ok(format($$select public.set_post_sections(%L, array[%L]::uuid[])$$, :'pub', :'walks'),
  'P0001', null, 'nobody files someone else''s post into sections');
select throws_ok(format($$insert into public.sections (owner_id, slug, title, position) values (%L, 'forged', 'x', 1)$$, :'writer'),
  '42501', null, 'nobody adds sections to someone else''s blog');
select tests.as_user(:'writer');
select lives_ok(format($$select public.set_post_sections(%L, array[%L]::uuid[])$$, :'pub', :'walks'),
  'the author files their post into their section');
select throws_ok(format($$select public.set_post_sections(%L, array[%L]::uuid[])$$, :'pub', :'reader_section'),
  'P0001', null, 'a post can''t go into someone else''s section');

select lives_ok(format($$select public.set_post_topics(%L, array['books', 'history'])$$, :'pub'),
  'the author picks topics');
select throws_ok(format($$select public.set_post_topics(%L, array['books', 'history', 'art', 'film'])$$, :'pub'),
  'P0001', null, 'at most three topics');
select throws_ok(format($$select public.set_post_topics(%L, array['not-a-topic'])$$, :'pub'),
  'P0001', null, 'only known topics');
select throws_ok(format($$insert into public.post_topics (post_id, topic) values (%L, 'art')$$, :'pub'),
  '42501', null, 'topics are set only through set_post_topics');
select throws_ok($$update public.topics set name = 'Spam' where slug = 'books'$$,
  '42501', null, 'the topic list is read-only');
-- Not updatable at all (it joins the counts), so Postgres refuses before checking rights.
select throws_ok($$update public.topic_stats set name = 'Spam' where slug = 'books'$$,
  '55000', null, 'topic stats are read-only');
select tests.as_user(:'reader');
select throws_ok(format($$select public.set_post_topics(%L, array['art'])$$, :'pub'),
  'P0001', null, 'nobody sets topics on someone else''s post');
select tests.as_anon();
select set_eq(format($$select topic from public.post_topics where post_id = %L$$, :'pub'),
  array['books', 'history'], 'topics of a public post are public');


-- Pins: up to three; a fourth unpins the one pinned longest ago -------------------------------

reset role;
select tests.post(:'writer', 'pin-1') as pin1 \gset
select tests.post(:'writer', 'pin-2') as pin2 \gset
select tests.post(:'writer', 'pin-3') as pin3 \gset
select tests.post(:'writer', 'pin-4') as pin4 \gset
select tests.post(:'writer', 'pin-draft', 'draft') as pin_draft \gset
select tests.as_user(:'writer');
update public.posts set pinned = true, pin_color = '#1c4e9e' where id = :'pin1';
update public.posts set pinned = true where id = :'pin2';
update public.posts set pinned = true where id = :'pin3';
select set_eq(format($$select id from public.posts where author_id = %L and pinned$$, :'writer'),
  array[:'pin1', :'pin2', :'pin3']::uuid[], 'three posts can be pinned');
-- Saving a pinned post again (every Update does) keeps its place in line.
update public.posts set pinned = true where id = :'pin1';
update public.posts set pinned = true where id = :'pin4';
select set_eq(format($$select id from public.posts where author_id = %L and pinned$$, :'writer'),
  array[:'pin2', :'pin3', :'pin4']::uuid[], 'a fourth unpins the one pinned longest ago');
select is((select pin_color from public.posts where id = :'pin1'), null, 'and clears its color');
select throws_ok(format($$update public.posts set pinned = true where id = %L$$, :'pin_draft'),
  '23514', null, 'drafts can''t be pinned');
select throws_ok(format($$update public.posts set pinned_at = now() where id = %L$$, :'pin1'),
  '42501', null, 'pin order is the database''s');

select * from finish();
rollback;
