-- Moderation: who moderates, what each action does, automatic hiding, suspensions and limits.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('admin-ann') as admin \gset
select tests.user('mod-max') as mod \gset
select tests.user('writer-wes') as writer \gset
select tests.user('reader-rae') as reader \gset
select tests.user('rep-one') as r1 \gset
select tests.user('rep-two') as r2 \gset
select tests.user('rep-three') as r3 \gset
select tests.user('newbie', interval '1 hour') as newbie \gset
insert into public.moderators (user_id, role) values (:'admin', 'admin'), (:'mod', 'moderator');
select tests.post(:'writer', 'wes-post') as post \gset
insert into public.comments (post_id, author_id, body) values (:'post', :'reader', 'Rude words') returning id as comment \gset

-- Who moderates ---------------------------------------------------------------------------------

select tests.as_user(:'reader');
select is(public.is_moderator(), false, 'readers aren''t moderators');
select throws_ok('select * from public.moderators', '42501', null, 'the moderator list is private');
select throws_ok(format($$insert into public.moderators (user_id) values (%L)$$, :'reader'), '42501', null, 'nobody appoints themselves');
select throws_ok(format('select public.moderate_post(%L, true, %L)', :'post', 'x'), '42501', null, 'readers can''t hide posts');
select throws_ok(format('select public.moderate_comment(%s, true, %L)', :'comment', 'x'), '42501', null, 'readers can''t remove comments');
select throws_ok(format('select public.suspend_account(%L, null, %L)', :'writer', 'x'), '42501', null, 'readers can''t suspend');
select throws_ok('select * from public.moderation_queue()', '42501', null, 'readers can''t see the queue');
select is((select count(*) from public.moderation_actions), 0::bigint, 'readers can''t read the log');
select tests.as_user(:'mod');
select is(public.is_moderator(), true, 'moderators are moderators');

-- Reports ---------------------------------------------------------------------------------------

select tests.as_user(:'reader');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', %L, 'spam')$$, :'post'), 'a reader reports a post');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason, details) values (auth.uid(), 'profile', %L, 'impersonation', 'Pretends to be me')$$, :'writer'), 'and a blog');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (%L, 'post', %L, 'spam')$$, :'r1', :'post'),
  '42501', null, 'nobody reports in someone else''s name');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason, status) values (auth.uid(), 'comment', '%s', 'spam', 'resolved')$$, :'comment'),
  '42501', null, 'a report''s status is the moderators''');
select throws_ok($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', gen_random_uuid()::text, 'spam')$$,
  'P0001', null, 'only things the reporter can see can be reported');
select tests.as_user(:'r1');
select is((select count(*) from public.reports), 0::bigint, 'reports are private to their reporter');
select tests.as_user(:'mod');
select is((select count(*) from public.reports where reporter_id = :'reader'), 2::bigint, 'moderators see everyone''s reports');
select is((select reports from public.moderation_queue() where target_id = :'post'::text), 1, 'the queue groups reports');

-- Automatic hiding ------------------------------------------------------------------------------

select tests.as_user(:'r1');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post', 'spam');
select tests.as_user(:'newbie');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post', 'spam');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post'), 'visible', 'two established reporters and a brand-new account don''t hide a post');
select tests.as_user(:'r2');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post', 'spam');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post'), 'pending', 'three established reporters hide it until a moderator looks');
select tests.as_anon();
select is((select count(*) from public.listed_posts where id = :'post'), 0::bigint, 'readers no longer see it');
select tests.as_user(:'writer');
select is((select count(*) from public.get_post_by_slug(:'writer', 'wes-post')), 1::bigint, 'its author still does');
select is((select count(*) from public.notifications where kind = 'post_pending'), 1::bigint, 'and is told why');
select is((select actor_id from public.notifications where kind = 'post_pending'), :'writer'::uuid, 'from Quire, not from a named moderator');

select tests.as_user(:'mod');
select lives_ok(format('select public.dismiss_reports(%L, %L, %L)', 'post', :'post', 'Not spam'), 'a moderator dismisses the reports');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post'), 'visible', 'dismissing brings back what was hidden automatically');
select is((select count(*) from public.reports where target_id = :'post'::text and status = 'open'), 0::bigint, 'and closes the reports');

-- Reporters the author blocked don't count.
select tests.post(:'writer', 'wes-two') as post2 \gset
insert into public.blocks (blocker_id, blocked_id) values (:'writer', :'r3');
select tests.as_user(:'r1');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post2', 'spam');
select tests.as_user(:'r2');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post2', 'spam');
select tests.as_user(:'r3');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post2', 'spam');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post2'), 'visible', 'a reporter the author blocked doesn''t count towards hiding');

-- Moderators' content isn't hidden automatically.
select tests.post(:'mod', 'max-post') as modpost \gset
select tests.as_user(:'r1');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'modpost', 'spam');
select tests.as_user(:'r2');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'modpost', 'spam');
select tests.as_user(:'reader');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'modpost', 'spam');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'modpost'), 'visible', 'moderators'' posts are never hidden automatically');

-- Hiding and restoring posts ---------------------------------------------------------------------

select tests.as_user(:'mod');
select lives_ok(format('select public.moderate_post(%L, true, %L)', :'post', 'Spam links'), 'a moderator hides a post');
select tests.as_user(:'writer');
select is((select moderation_reason from public.posts where id = :'post'), 'Spam links', 'its author sees the reason');
select tests.as_user(:'mod');
select is((select count(*) from public.get_post_by_slug(:'writer', 'wes-post')), 1::bigint, 'moderators can open a hidden post');
select lives_ok(format('select public.moderate_post(%L, false, %L)', :'post', 'Fixed'), 'and restore it');
reset role;
select tests.as_nobody();
select is((select moderation from public.posts where id = :'post'), 'visible', 'restored');
select tests.post(:'writer', 'wes-queued', 'scheduled') as queued \gset
select tests.post(:'writer', 'wes-draft', 'draft') as wdraft \gset
select tests.as_user(:'mod');
select is((select count(*) from public.get_post_by_slug(:'writer', 'wes-draft')), 0::bigint, 'moderators never open drafts');
select is((select count(*) from public.get_post_by_slug(:'writer', 'wes-queued')), 0::bigint, 'nor posts that haven''t gone out');

-- Removing and restoring comments ------------------------------------------------------------------

select lives_ok(format('select public.moderate_comment(%s, true, %L)', :'comment', 'Harassment'), 'a moderator removes a comment');
select tests.as_anon();
select is((select body from public.comments where id = :'comment'), '', 'its words are gone for everyone');
select tests.as_user(:'reader');
update public.comments set body = 'Rude words again' where id = :'comment';
select is((select body from public.comments where id = :'comment'), '', 'its author can''t write it back');
select throws_ok(format($$insert into public.comments (post_id, author_id, parent_id, body) values (%L, auth.uid(), %s, 'reply')$$, :'post', :'comment'),
  'P0001', null, 'nobody replies to a removed comment');
select is((select count(*) from public.notifications where kind = 'comment_removed'), 1::bigint, 'its author is told');
select tests.as_user(:'mod');
select is((select snapshot ->> 'body' from public.moderation_actions where target_id = :'comment'::text and snapshot ? 'body'), 'Rude words',
  'moderators keep the words in the log');
select lives_ok(format('select public.moderate_comment(%s, false, %L)', :'comment', 'On reflection, fine'), 'and can restore it');
reset role;
select tests.as_nobody();
select is((select body from public.comments where id = :'comment'), 'Rude words', 'restoring brings the words back exactly');

-- Restoring never brings back what the author deleted.
reset role;
select tests.as_nobody();
insert into public.comments (post_id, author_id, parent_id, body) values (:'post', :'r1', :'comment', 'A reply that keeps the thread');
select tests.as_user(:'mod');
select public.moderate_comment(:'comment', true, 'again');
select tests.as_user(:'reader');
select public.delete_comment(:'comment');
select tests.as_user(:'mod');
select public.moderate_comment(:'comment', false, 'restore');
reset role;
select tests.as_nobody();
select is((select body from public.comments where id = :'comment'), '',
  'a comment its author deleted stays deleted after a restore');

-- Suspensions -------------------------------------------------------------------------------------

select tests.as_user(:'mod');
select throws_ok(format('select public.suspend_account(%L, null, %L)', :'mod', 'x'), 'P0001', null, 'moderators can''t suspend themselves');
select throws_ok(format('select public.suspend_account(%L, null, %L)', :'admin', 'x'), '42501', null, 'only admins suspend moderators');
select throws_ok(format($$select public.suspend_account(%L, now() - interval '1 day', 'x')$$, :'reader'), 'P0001', null, 'a suspension ends in the future');
select lives_ok(format($$select public.suspend_account(%L, now() + interval '7 days', 'Spam', true)$$, :'reader'), 'a moderator suspends a reader for a week, removing their comments');

select tests.as_user(:'reader');
select is((select reason from public.suspensions), 'Spam', 'the suspended person sees why');
select throws_ok('select created_by from public.suspensions', '42501', null, 'but not which moderator did it');
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'x')$$, :'post'), 'P0001', null, 'suspended: no commenting');
select throws_ok(format($$insert into public.reactions (post_id, user_id, emoji) values (%L, auth.uid(), '👍')$$, :'post'), 'P0001', null, 'suspended: no reacting');
select throws_ok(format($$insert into public.follows (follower_id, followee_id) values (auth.uid(), %L)$$, :'writer'), 'P0001', null, 'suspended: no following');
select throws_ok(format($$insert into public.reposts (user_id, post_id) values (auth.uid(), %L)$$, :'post'), 'P0001', null, 'suspended: no reposting');
select throws_ok($$update public.profiles set bio = 'Buy now' where id = auth.uid()$$, 'P0001', null, 'suspended: no profile changes');
select throws_ok($$insert into public.menu_links (owner_id, title, url, position) values (auth.uid(), 'Shop', 'https://spam.example', 0)$$, 'P0001', null, 'suspended: no menu links');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', %L, 'spam')$$, :'post2'), 'P0001', null, 'suspended: no reports');
select throws_ok(format('select public.unsuspend_account(%L)', :'reader'), '42501', null, 'nobody lifts their own suspension');
select tests.as_anon();
select is((select count(*) from public.comments where author_id = :'reader' and moderation = 'visible' and body <> ''), 0::bigint,
  'their comments were taken down with the suspension');

-- A suspended moderator has no powers.
select tests.as_user(:'admin');
select lives_ok(format($$select public.suspend_account(%L, null, 'Abuse of tools')$$, :'mod'), 'an admin suspends a moderator');
select tests.as_user(:'mod');
select is(public.is_moderator(), false, 'a suspended moderator is no moderator');
select throws_ok(format('select public.moderate_post(%L, true, %L)', :'post', 'x'), '42501', null, 'and can''t act');
select throws_ok(format('select public.unsuspend_account(%L)', :'mod'), '42501', null, 'or lift their own suspension');
select tests.as_user(:'admin');
select lives_ok(format('select public.unsuspend_account(%L)', :'mod'), 'an admin lifts it');

-- A shorter suspension never replaces a longer one.
select public.suspend_account(:'reader', null, 'Permanent');
select public.suspend_account(:'reader', now() + interval '1 day', 'Shorter');
reset role;
select tests.as_nobody();
select is((select until from public.suspensions where profile_id = :'reader'), null::timestamptz, 'a shorter suspension doesn''t shorten a longer one');
select is((select moderator_handle from public.moderation_actions where action = 'suspend' order by id desc limit 1), 'admin-ann',
  'the log records who acted');

-- Limits for new accounts ---------------------------------------------------------------------------

select tests.as_user(:'newbie');
do $$
begin
  for i in 1..10 loop
    insert into public.comments (post_id, author_id, body)
    values ((select id from public.posts where slug = 'wes-two'), (select auth.uid()), 'hello ' || i);
  end loop;
end;
$$;
select throws_ok(format($$insert into public.comments (post_id, author_id, body) values (%L, auth.uid(), 'eleventh')$$, :'post2'),
  'P0001', null, 'a new account gets at most ten comments an hour');
do $$
begin
  for i in 1..3 loop
    insert into public.posts (author_id, slug, title) values ((select auth.uid()), 'nb' || i, 'Post ' || i);
    update public.posts set status = 'published' where slug = 'nb' || i and author_id = (select auth.uid());
  end loop;
end;
$$;
insert into public.posts (author_id, slug, title) values (auth.uid(), 'nb4', 'Post 4');
select throws_ok($$update public.posts set status = 'published' where slug = 'nb4' and author_id = auth.uid()$$,
  'P0001', null, 'a new account publishes at most three posts a day');
select throws_ok($$update public.posts set status = 'scheduled', scheduled_at = now() + interval '5 minutes' where slug = 'nb4' and author_id = auth.uid()$$,
  'P0001', null, 'scheduling a few minutes ahead doesn''t get around it');
select lives_ok($$update public.posts set status = 'scheduled', scheduled_at = now() + interval '3 days' where slug = 'nb4' and author_id = auth.uid()$$,
  'scheduling for another day is fine');

select * from finish();
rollback;
