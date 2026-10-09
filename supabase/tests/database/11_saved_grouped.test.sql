-- Replies to people who blocked you, the reading list, and grouped notifications.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('sg-ada') as ada \gset
select tests.user('sg-bea') as bea \gset
select tests.user('sg-cal') as cal \gset
select tests.user('sg-dan') as dan \gset
select tests.user('sg-eve') as eve \gset

-- Replies ----------------------------------------------------------------------------------

-- Cal writes; Ada comments under Cal's post and has blocked Bea.
select tests.post(:'cal', 'sg-open') as open \gset
insert into public.comments (post_id, author_id, body) values (:'open', :'ada', 'Ada here') returning id as ada_comment \gset
insert into public.blocks (blocker_id, blocked_id) values (:'ada', :'bea');

select tests.as_user(:'bea');
select throws_ok(format($$insert into public.comments (post_id, author_id, parent_id, body) values (%L, auth.uid(), %s, 'hey')$$, :'open', :'ada_comment'),
  '42501', null, 'someone Ada blocked can''t reply to her comment under another post');
select lives_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'on the post')$$, :'open'),
  'but can still comment on the post itself');
reset role;
select tests.as_user(:'dan');
select lives_ok(format($$insert into public.comments (post_id, author_id, parent_id, body) values (%L, auth.uid(), %s, 'hi Ada')$$, :'open', :'ada_comment'),
  'everyone else can reply to her');
reset role;
select tests.as_nobody();

-- Saved posts ------------------------------------------------------------------------------

select tests.post(:'cal', 'sg-link', 'friends') as link \gset
insert into public.friends (owner_id, friend_id) values (:'cal', :'ada');
select tests.post(:'cal', 'sg-draft', 'draft') as draft \gset

select tests.as_user(:'ada');
select lives_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'open'), 'a reader saves a listed post');
select throws_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'draft'), '42501', null, 'not a draft');
select lives_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'link'), 'and a Friends post, when on the writer''s list');
select throws_ok(format($$insert into public.saved_posts (user_id, post_id) values (%L, %L)$$, :'bea', :'open'), '42501', null, 'nobody saves for someone else');
select set_eq($$select slug from public.saved_posts_page(0, 20)$$, array['sg-link', 'sg-open'],
  'the reading list has both');
reset role;
update public.saved_posts set created_at = now() - interval '2 days'
  where user_id = :'ada' and post_id = :'link';
select tests.as_user(:'ada');
select results_eq($$select slug from public.saved_posts_page(0, 20)$$,
  $$values ('sg-open'::text), ('sg-link')$$, 'the list: newest saves first');
select results_eq($$select slug from public.saved_posts_page(0, 5, true)$$,
  $$values ('sg-link'::text), ('sg-open')$$, 'beside the home feed: the ones waiting longest first');
reset role;
select tests.as_user(:'cal');
select throws_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'open'), '42501', null, 'writers don''t save their own posts');
select is_empty($$select * from public.saved_posts$$, 'and can''t see who saved theirs');
select is_empty($$select * from public.saved_posts_page(0, 20)$$, 'someone else''s list is empty to them');
update public.posts set status = 'draft' where id = :'link';
reset role;
select tests.as_user(:'ada');
select results_eq($$select slug from public.saved_posts_page(0, 20)$$, $$values ('sg-open')$$,
  'a post taken back to drafts drops out of the list');
reset role;
select tests.as_anon();
select throws_ok($$select * from public.saved_posts_page(0, 20)$$, '42501', null, 'signed out there is no list');
reset role;
select tests.as_nobody();

-- Grouped notifications --------------------------------------------------------------------

select tests.post(:'ada', 'sg-ada-post') as ada_post \gset
delete from public.notifications where recipient_id = :'ada';
insert into public.reactions (post_id, user_id, emoji) values
  (:'ada_post', :'cal', '❤️'), (:'ada_post', :'dan', '🔥'), (:'ada_post', :'eve', '❤️');
insert into public.follows (follower_id, followee_id) values (:'cal', :'ada'), (:'dan', :'ada');
insert into public.comments (post_id, author_id, body) values (:'ada_post', :'cal', 'First'), (:'ada_post', :'dan', 'Second');

select tests.as_user(:'ada');
select is((select count(*)::int from public.notification_groups('all', 30)), 4,
  'three reactions make one entry, two follows one, and each comment its own');
select results_eq(
  $$select actor_count, cardinality(actor_ids), emojis from public.notification_groups('likes', 30)$$,
  $$values (3, 2, array['❤️', '🔥'])$$,
  'the reactions entry counts three people, names the newest two, and lists each emoji once');
select is((select count(*)::int from public.notification_groups('comments', 30)), 2, 'the comments tab has the two comments');
select ok((select g.actor_ids[1] = n.actor_id and g.actor_ids[2] <> n.actor_id
    from public.notification_groups('likes', 30) g join public.notifications n on n.id = g.latest_id),
  'the newest person comes first and isn''t named twice, even when reactions arrive together');
select is((select actor_count from public.notification_groups('follows', 30)), 2, 'the follows tab one entry for two people');
select ok((select bool_and(unread) from public.notification_groups('all', 30)), 'all unread to begin with');
reset role;
select tests.as_user(:'bea');
select is_empty($$select * from public.notification_groups('all', 30)$$, 'nobody sees someone else''s');
reset role;
select tests.as_nobody();

select * from finish();
rollback;
