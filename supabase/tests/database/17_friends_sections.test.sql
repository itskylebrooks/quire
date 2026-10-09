-- Friends-only sections: seen by the writer and their friends, by nobody else. A public post in
-- one is still public everywhere; only the section is kept from the rest.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('fs-writer') as writer \gset
select tests.user('fs-friend') as friend \gset
select tests.user('fs-follower') as follower \gset
insert into public.follows (follower_id, followee_id) values
  (:'friend', :'writer'), (:'follower', :'writer'), (:'writer', :'friend'), (:'writer', :'follower');
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');

select tests.as_user(:'writer');
insert into public.sections (owner_id, slug, title) values (auth.uid(), 'open', 'Open')
  returning id as open_section \gset
insert into public.sections (owner_id, slug, title, audience) values (auth.uid(), 'close', 'Close', 'friends')
  returning id as close_section \gset
select throws_ok($$insert into public.sections (owner_id, slug, title, audience) values (auth.uid(), 'odd', 'Odd', 'everyone')$$,
  '23514', null, 'a section is public or for friends, nothing else');
reset role;
select tests.post(:'writer', 'fs-public') as public_post \gset
select tests.post(:'writer', 'fs-close', 'friends') as close_post \gset
insert into public.post_sections (post_id, section_id) values
  (:'public_post', :'close_section'), (:'close_post', :'close_section'), (:'public_post', :'open_section');

-- The writer and the friend ------------------------------------------------------------------

select tests.as_user(:'writer');
select is((select count(*) from public.sections where owner_id = :'writer'), 2::bigint, 'the writer sees both sections');
select lives_ok(format($$update public.sections set audience = 'public' where id = %L$$, :'close_section'), 'and can open one up');
update public.sections set audience = 'friends' where id = :'close_section';
reset role;

select tests.as_user(:'friend');
select set_eq(format('select slug from public.sections where owner_id = %L', :'writer'),
  array['open', 'close'], 'a friend sees the Friends section in the menu');
select set_eq(format('select id from public.blog_posts(%L, %L)', :'writer', :'close_section'),
  format('values (%L::uuid), (%L::uuid)', :'public_post', :'close_post'),
  'and both kinds of post in it');
update public.sections set audience = 'public' where id = :'close_section';
reset role;
select tests.as_nobody();
select is((select audience from public.sections where id = :'close_section'), 'friends', 'but can''t change it');
reset role;

-- Everyone else ------------------------------------------------------------------------------

select tests.as_user(:'follower');
select set_eq(format('select slug from public.sections where owner_id = %L', :'writer'),
  array['open'], 'a follower off the list sees only the public section');
select is((select count(*) from public.blog_posts(:'writer', :'open_section')), 1::bigint, 'with its post');
select is((select count(*) from public.blog_posts(:'writer')), 1::bigint,
  'the public post is still on the blog, the Friends post still isn''t');
select is((select count(*) from public.blog_posts(:'writer', :'close_section')), 1::bigint,
  'guessing the section''s id gives only what was public anyway');
reset role;

select tests.as_anon();
select set_eq(format('select slug from public.sections where owner_id = %L', :'writer'),
  array['open'], 'signed out: only the public section');
reset role;

-- Off the list, off the section.
select tests.as_user(:'writer');
delete from public.friends where friend_id = :'friend';
reset role;
select tests.as_user(:'friend');
select set_eq(format('select slug from public.sections where owner_id = %L', :'writer'),
  array['open'], 'off the list: the Friends section is gone');
reset role;

select * from finish();
rollback;
