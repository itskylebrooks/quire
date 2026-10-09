-- Friends posts: seen only by the people on the writer's own list, on every surface. A follower
-- who isn't on the list, someone signed out, a stranger: none of them can read, count, comment,
-- save, recommend, report or hear about one. Mutual follows unlock nothing.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('fr-writer') as writer \gset
select tests.user('fr-friend') as friend \gset
select tests.user('fr-follower') as follower \gset
select tests.user('fr-mod') as moderator \gset
insert into public.moderators (user_id, role) values (:'moderator', 'moderator');
-- Both follow the writer, and the writer follows both back: only the list decides.
insert into public.follows (follower_id, followee_id) values
  (:'friend', :'writer'), (:'follower', :'writer'), (:'writer', :'friend'), (:'writer', :'follower');
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');
insert into public.topic_follows (user_id, topic) values (:'friend', 'books'), (:'follower', 'books');
insert into public.email_subscribers (author_id, email, confirmed_at) values (:'writer', 'fan@example.com', now());

select tests.post(:'writer', 'fr-open', 'published', 'Open words about zebras') as open_post \gset
select tests.post(:'writer', 'fr-close', 'friends', 'Close words about zebras') as close_post \gset
insert into public.post_topics (post_id, topic) values (:'open_post', 'books'), (:'close_post', 'books');
insert into public.comments (post_id, author_id, body) values (:'close_post', :'friend', 'Lovely, @fr-follower')
  returning id as close_comment \gset
insert into public.reactions (post_id, user_id, emoji) values (:'close_post', :'friend', '👍');
insert into public.comment_likes (comment_id, user_id) values (:'close_comment', :'writer');

-- Hearing about it --------------------------------------------------------------------------

select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'close_post'
  and recipient_id = :'friend'), 1::bigint, 'the friend hears about the new post');
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'close_post'
  and recipient_id = :'follower'), 0::bigint, 'a follower who isn''t on the list doesn''t');
select is((select count(*) from public.post_email_queue where post_id = :'close_post' and recipient_id = :'follower'),
  0::bigint, 'no email for them either');
select is((select count(*) from public.post_email_queue where post_id = :'close_post' and subscriber_id is not null),
  0::bigint, 'nor for email-only subscribers');
select is((select count(*) from public.notifications where kind = 'mention' and recipient_id = :'follower'),
  0::bigint, 'being mentioned in a comment there doesn''t give it away');

-- Reading, as everyone who isn't on the list --------------------------------------------------

select tests.as_anon();
select is((select count(*) from public.posts where id = :'close_post'), 0::bigint, 'signed out: not in the table');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 0::bigint, 'signed out: not by its address');
select is((select count(*) from public.visible_posts where id = :'close_post'), 0::bigint, 'signed out: not on the blog');
select is((select count(*) from public.comments where post_id = :'close_post'), 0::bigint, 'signed out: no comments');
select is((select count(*) from public.reaction_counts where post_id = :'close_post'), 0::bigint, 'signed out: no reaction counts');
select is((select count(*) from public.comment_like_counts where comment_id = :'close_comment'), 0::bigint, 'signed out: no like counts');
select is((select count(*) from public.post_topics where post_id = :'close_post'), 0::bigint, 'signed out: no topics');
select is((select count(*) from public.post_media(array[:'close_post'::uuid])), 0::bigint, 'signed out: no card data');
select is((select count(*) from public.open_post_source(:'close_post')), 0::bigint, 'signed out: no source');
select is((select count(*) from public.related_posts(:'close_post', 5)), 0::bigint, 'signed out: no related posts from it');
select is((select posts from public.profile_stats where id = :'writer'), 1::bigint, 'signed out: the post count leaves it out');
reset role;

select tests.as_user(:'follower');
select is((select count(*) from public.posts where id = :'close_post'), 0::bigint, 'a follower: not in the table');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 0::bigint, 'a follower: not by its address');
select is((select count(*) from public.blog_posts(:'writer')), 1::bigint, 'a follower: the blog shows only the public post');
select is((select count(*) from public.following_feed() where post_id = :'close_post'), 0::bigint, 'a follower: not in Following');
select is((select count(*) from public.comments where post_id = :'close_post'), 0::bigint, 'a follower: no comments');
select ok(not public.post_accepts(:'close_post', 'comment'), 'a follower: can''t comment');
select throws_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'close_post'),
  '42501', null, 'a follower: can''t save it');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', %L, 'spam')$$, :'close_post'),
  'P0001', null, 'a follower: can''t report what they can''t see');
select is((select count(*) from public.friends), 0::bigint, 'a follower: can''t read anyone''s friends list');
select throws_ok(format($$select public.can_view_post(p, %L) from public.posts p limit 1$$, :'friend'),
  '42501', null, 'nobody can ask whether someone else may see a post');
select throws_ok(format($$select public.is_friend(%L, %L)$$, :'writer', :'friend'),
  '42501', null, 'nor who is on someone''s list');
reset role;

-- Reading, as the friend ----------------------------------------------------------------------

select tests.as_user(:'friend');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 1::bigint, 'the friend opens it');
select is((select count(*) from public.blog_posts(:'writer')), 2::bigint, 'the friend sees it on the blog');
select is((select count(*) from public.following_feed() where post_id = :'close_post'), 1::bigint, 'and in Following');
select is((select count(*) from public.comments where post_id = :'close_post'), 1::bigint, 'with its comments');
select ok(public.post_accepts(:'close_post', 'comment'), 'and can comment');
select lives_ok(format($$insert into public.saved_posts (user_id, post_id) values (auth.uid(), %L)$$, :'close_post'), 'and save it');
select throws_ok(format($$insert into public.reposts (user_id, post_id) values (auth.uid(), %L)$$, :'close_post'),
  '42501', null, 'but never recommend it');
-- Public lists never carry it, not even for a friend.
select is((select count(*) from public.search_posts('zebras', 0, 20) where id = :'close_post'), 0::bigint, 'not in search');
select is((select count(*) from public.topics_feed(0, 50) where post_id = :'close_post'), 0::bigint, 'not in Topics');
select is((select count(*) from public.trending_posts where id = :'close_post'), 0::bigint, 'not in Trending');
select is((select count(*) from public.listed_posts where id = :'close_post'), 0::bigint, 'not listed anywhere public');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', %L, 'other')$$, :'close_post'),
  'a friend can report it');
reset role;

-- Moderators see a Friends post only once it was reported -------------------------------------

select tests.as_user(:'moderator');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 1::bigint, 'reported: a moderator can review it');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-open')), 1::bigint, 'public posts as ever');
reset role;
select tests.post(:'writer', 'fr-unreported', 'friends') as unreported \gset
select tests.as_user(:'moderator');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-unreported')), 0::bigint, 'unreported: not even moderators');
reset role;

-- Leaving the list, being blocked, a post turning private ---------------------------------------

select tests.as_user(:'writer');
delete from public.friends where friend_id = :'friend';
reset role;
select tests.as_user(:'friend');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 0::bigint, 'off the list: gone at once');
select is((select count(*) from public.saved_posts_page(0, 20)), 0::bigint, 'and out of their saved posts');
reset role;
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');
insert into public.blocks (blocker_id, blocked_id) values (:'writer', :'friend');
select tests.as_user(:'friend');
select is((select count(*) from public.get_post_by_slug(:'writer', 'fr-close')), 0::bigint, 'blocked by the writer: gone, list or not');
reset role;
delete from public.blocks where blocker_id = :'writer';
-- The block ended the friendship; friends again for what follows.
insert into public.friends (owner_id, friend_id) values (:'writer', :'friend');

select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'open_post'
  and recipient_id = :'follower'), 1::bigint, 'a public post reaches every follower');
update public.posts set audience = 'friends' where id = :'open_post';
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'open_post'
  and recipient_id = :'follower'), 0::bigint, 'made Friends-only: taken back from people not on the list');
select is((select count(*) from public.notifications where kind = 'new_post' and post_id = :'open_post'
  and recipient_id = :'friend'), 1::bigint, 'and kept for the friend');
select is((select count(*) from public.post_email_queue where post_id = :'open_post' and sent_at is null
  and (subscriber_id is not null or recipient_id = :'follower')), 0::bigint, 'with its unsent emails');

select throws_ok($$update public.posts set status = 'hidden' where slug = 'fr-open'$$, '23514', null,
  'there is no link-only state any more');

select * from finish();
rollback;
