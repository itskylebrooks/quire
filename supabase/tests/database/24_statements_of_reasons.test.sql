-- What the Digital Services Act asks: a decision that restricts someone names a rule and a
-- reason, "illegal content" is reported with an explanation in good faith, reporters hear the
-- outcome; and reading history is unlinked from readers after 90 days.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('sr-mod') as mod \gset
select tests.user('sr-writer') as writer \gset
select tests.user('sr-reader') as reader \gset
select tests.user('sr-other') as other \gset
insert into public.moderators (user_id, role) values (:'mod', 'moderator');
select tests.post(:'writer', 'sr-post') as post \gset
select tests.post(:'writer', 'sr-second') as second \gset
insert into public.comments (post_id, author_id, body) values (:'post', :'reader', 'Rude words') returning id as comment \gset

-- Reporting illegal content ----------------------------------------------------------------------

select tests.as_user(:'reader');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', %L, 'illegal')$$, :'post'),
  '23514', null, 'a notice of illegal content says why');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason, details) values (auth.uid(), 'post', %L, 'illegal', 'Copies my whole essay without permission')$$, :'post'),
  '23514', null, 'and is made in good faith');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason, details, good_faith) values (auth.uid(), 'post', %L, 'illegal', 'Copies my whole essay without permission', true)$$, :'post'),
  'with both, it goes through');
select tests.as_user(:'other');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'post', :'post', 'spam');
insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'comment', :'comment', 'harassment');

-- A decision names the rule and says why ----------------------------------------------------------

select tests.as_user(:'mod');
select throws_ok(format('select public.moderate_post(%L, true, %L)', :'post', ''), 'P0001', 'A reason is needed',
  'hiding needs a reason');
select throws_ok(format('select public.moderate_post(%L, true, %L, %L)', :'post', 'Copied', 'rudeness'), 'P0001', 'Unknown rule',
  'the rule is one of the Content rules');
select throws_ok(format('select public.moderate_comment(%s, true, %L)', :'comment', '   '), 'P0001', 'A reason is needed',
  'removing a comment needs a reason');
select throws_ok(format('select public.suspend_account(%L, null, %L)', :'reader', ''), 'P0001', 'A reason is needed',
  'suspending needs a reason');
select lives_ok(format('select public.moderate_post(%L, true, %L, %L)', :'post', 'Copied from another blog', 'illegal'),
  'a post is hidden with its rule and reason');
reset role;
select tests.as_nobody();
select is((select moderation_rule from public.posts where id = :'post'), 'illegal', 'the post records the rule');
select is((select rule from public.moderation_actions where action = 'hide_post' and target_id = :'post'::text), 'illegal',
  'so does the log');
select is((select data from public.notifications where kind = 'post_hidden' and recipient_id = :'writer'),
  '{"rule": "illegal", "reason": "Copied from another blog"}'::jsonb, 'and the author''s notice carries both');

-- Reporters hear the outcome -----------------------------------------------------------------------

select is((select count(*) from public.notifications where kind = 'report_resolved' and recipient_id = :'reader'), 1::bigint,
  'the first reporter is told the report was acted on');
select is((select count(*) from public.notifications where kind = 'report_resolved' and recipient_id = :'other'), 1::bigint,
  'and so is the second');
select is((select data ->> 'target' from public.notifications where kind = 'report_resolved' and recipient_id = :'reader'), 'post',
  'the notice says what the report was about');
select is((select actor_id from public.notifications where kind = 'report_resolved' and recipient_id = :'reader'), :'reader'::uuid,
  'from Quire, not from a named moderator');
select is((select status from public.reports where reporter_id = :'reader' and target_id = :'post'::text), 'resolved',
  'the report is closed as acted on');

select tests.as_user(:'mod');
select public.dismiss_reports('comment', :'comment'::text, 'Blunt, not abusive');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where kind = 'report_dismissed' and recipient_id = :'other'), 1::bigint,
  'a dismissed report is answered too');
select is((select comment_id from public.notifications where kind = 'report_dismissed' and recipient_id = :'other'), :'comment'::bigint,
  'pointing at the comment');
select is((select count(*) from public.notifications where kind like 'report_%' and recipient_id = :'writer'), 0::bigint,
  'nobody else hears about it');

-- Restoring restricts nobody, so it needs no reason; the post forgets the rule.
select tests.as_user(:'mod');
select lives_ok(format('select public.moderate_post(%L, false)', :'post'), 'restoring needs no reason');
reset role;
select tests.as_nobody();
select is((select moderation_rule from public.posts where id = :'post'), '', 'the rule is cleared with the restore');

-- A suspension shows its rule to the person suspended ----------------------------------------------

select tests.as_user(:'mod');
select public.suspend_account(:'reader', now() + interval '7 days', 'Three warnings ignored', false, 'harassment');
select tests.as_user(:'reader');
select is((select rule from public.suspensions where profile_id = auth.uid()), 'harassment', 'the suspended person sees the rule');
select is((select data ->> 'rule' from public.notifications where kind = 'account_suspended' and recipient_id = auth.uid()), 'harassment',
  'and the notice names it');
reset role;
select tests.as_nobody();

-- Reading history is unlinked after 90 days ---------------------------------------------------------

insert into public.post_view_events (post_id, viewer, viewed_on, source, read) values
  (:'second', 'u:' || :'reader', current_date - 1, 'direct', true),
  (:'second', 'u:' || :'reader', current_date - 91, 'quire', true),
  (:'second', 'h:abcdefabcdefabcdef', current_date - 91, 'direct', false),
  (:'second', 'u:' || :'other', current_date - 401, 'direct', false);
select is(public.forget_old_views(), 2, 'two rows older than 90 days are unlinked');
select is((select count(*) from public.post_view_events where post_id = :'second'), 3::bigint,
  'the row older than 400 days is gone, the rest stay');
select is((select count(*) from public.post_view_events where post_id = :'second' and viewer = 'u:' || :'reader'), 1::bigint,
  'the recent view still says who');
select is((select count(*) from public.post_view_events where post_id = :'second' and viewed_on = current_date - 91 and viewer like 'x:%'), 2::bigint,
  'the old ones say nobody');
select is((select bool_and(read) from public.post_view_events where post_id = :'second' and viewed_on = current_date - 91 and source = 'quire'), true,
  'what the row counted (a read, where from) is kept');
select is(public.forget_old_views(), 0, 'running again changes nothing');
select tests.as_user(:'reader');
select throws_ok('select public.forget_old_views()', '42501', null, 'only the service role forgets');
reset role;

select * from finish();
rollback;
