-- Direct messages: only between friends, read only by the two of them, ended (not erased) by
-- unfriending or a block, reported and moderated one message at a time.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('dm-ana') as ana \gset
select tests.user('dm-ben') as ben \gset
select tests.user('dm-cal') as cal \gset
select tests.user('dm-mod') as mod \gset
select tests.user('dm-new', interval '1 hour') as newbie \gset
insert into public.moderators (user_id, role) values (:'mod', 'moderator');

-- Strangers can't write -------------------------------------------------------------------------

select tests.as_user(:'ana');
select throws_ok(format($$select public.send_message(%L, 'Hi')$$, :'ben'), 'P0001', 'Only between friends',
  'a stranger can''t start a conversation');
select throws_ok(format($$select public.send_message(%L, 'Hi')$$, :'ana'), 'P0001', 'Not to yourself',
  'nor write to yourself');
select throws_ok(format($$insert into public.conversations (user_a, user_b) values (%L, %L)$$,
  least(:'ana', :'ben'), greatest(:'ana', :'ben')), '42501', null, 'nobody starts a conversation by hand');
reset role;
select tests.as_nobody();

-- A one-way request is not a friendship.
select tests.as_user(:'ana');
select public.send_friend_request(:'ben');
select throws_ok(format($$select public.send_message(%L, 'Hi')$$, :'ben'), 'P0001', 'Only between friends',
  'asking to be friends isn''t being friends');
reset role;
select tests.as_user(:'ben');
select public.accept_friend_request(:'ana');
reset role;
select tests.as_nobody();

-- Friends write to each other ---------------------------------------------------------------

select tests.as_user(:'ana');
select ok(public.send_message(:'ben', '  Hello Ben  ') > 0, 'a friend writes');
select is((select count(*) from public.conversations), 1::bigint, 'one conversation');
select is((select body from public.messages order by id desc limit 1), 'Hello Ben', 'trimmed');
select throws_ok(format($$select public.send_message(%L, '   ')$$, :'ben'), 'P0001', null, 'not an empty one');
select throws_ok(format($$select public.send_message(%L, repeat('x', 2001))$$, :'ben'), 'P0001', null,
  'nor one over 2,000 characters');
select lives_ok(format($$select public.send_message(%L, repeat('y', 2000))$$, :'ben'), '2,000 is fine');
select throws_ok(format($$insert into public.messages (conversation_id, sender_id, body) values ((select id from public.conversations), auth.uid(), 'x')$$),
  '42501', null, 'messages go through send_message only');
select throws_ok($$update public.messages set body = 'changed'$$, '42501', null, 'no edits');
select throws_ok($$delete from public.messages$$, '42501', null, 'no deleting');
select is((select unread from public.conversations_page()), false, 'what you wrote yourself isn''t unread');
select is(public.unread_conversations(), 0, 'no dot for the writer');
reset role;
select tests.as_nobody();

-- Ben: unread until he opens it, and the same pair whoever writes.
select tests.as_user(:'ben');
select is((select count(*) from public.messages), 2::bigint, 'the other side reads them');
select is((select unread from public.conversations_page()), true, 'and has something unread');
select is(public.unread_conversations(), 1, 'one conversation to look at');
select is((select other_id from public.conversations_page()), :'ana'::uuid, 'the list names the friend');
select lives_ok(format($$select public.mark_conversation_read(%L)$$, (select id from public.conversations)), 'Ben opens it');
select is(public.unread_conversations(), 0, 'read now');
select is((select count(*) from public.conversation_reads), 1::bigint, 'Ben sees how far he read');
select ok(public.send_message(:'ana', 'Hi Ana') > 0, 'Ben answers');
select is((select count(*) from public.conversations), 1::bigint, 'in the same conversation');
reset role;
select tests.as_nobody();
select is((select count(*) from public.conversation_reads where user_id = :'ben'), 1::bigint,
  'one read mark per person and conversation');

-- The notice: one per conversation while it stays unread, never in the bell ---------------------

select id as thread from public.conversations
  where user_a = least(:'ana'::uuid, :'ben'::uuid) and user_b = greatest(:'ana'::uuid, :'ben'::uuid) \gset

select is((select count(*) from public.notifications where recipient_id = :'ben' and actor_id = :'ana' and kind = 'message'),
  1::bigint, 'Ana''s two messages left Ben one notice (read when he opened the thread)');
select is((select count(*) from public.notifications where recipient_id = :'ben' and actor_id = :'ana'
  and kind = 'message' and read_at is null), 0::bigint, 'opening the thread read it');
select is((select count(*) from public.notifications where recipient_id = :'ana' and actor_id = :'ben' and kind = 'message'
  and read_at is null), 1::bigint, 'Ben''s answer left Ana one, unread');
select tests.as_user(:'ben');
select lives_ok(format($$select public.send_message(%L, 'Still there?')$$, :'ana'), 'Ben writes again');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and actor_id = :'ben' and kind = 'message'),
  1::bigint, 'still one notice: the unread one stands for both');
select tests.as_user(:'ana');
select is_empty($$select 1 from public.notification_groups('all', 50) g join public.notifications n on n.id = g.latest_id where n.kind = 'message'$$,
  'the bell never lists it');
reset role;
select tests.as_nobody();
-- The email: only for those who turned it on, after a quarter of an hour unread, once an hour.
update public.account_settings set email_messages = true where user_id = :'ana';
select tests.as_service();
select is_empty(format($$select 1 from public.claim_message_emails(50) where user_id = %L$$, :'ana'),
  'nothing yet: the notice is fresh (time to read it in the app)');
reset role;
select tests.as_nobody();
update public.notifications set visible_at = now() - interval '20 minutes', created_at = now() - interval '20 minutes'
where recipient_id = :'ana' and kind = 'message';
select tests.as_service();
select results_eq(format($$select items from public.claim_message_emails(50) where user_id = %L$$, :'ana'),
  $$values ('[{"url": "/messages/dm-ben", "actor": "@dm-ben"}]'::jsonb)$$, 'then Ana is due one email naming Ben, with the way in');
select is_empty(format($$select 1 from public.claim_message_emails(50) where user_id = %L$$, :'ana'),
  'and not again for an hour');
select is_empty(format($$select 1 from public.claim_message_emails(50) where user_id = %L$$, :'ben'),
  'Ben, with it off, gets none');
reset role;
select tests.as_nobody();
select tests.as_user(:'ana');
select lives_ok(format($$select public.mark_conversation_read(%L)$$, :'thread'), 'Ana reads');
reset role;
select tests.as_nobody();
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'message' and read_at is null),
  0::bigint, 'and the notice is read');
-- The push kind is on for everyone who gets pushes.
select ok((select 'message' = any(push_kinds) from public.profiles where id = :'ana'), 'the push kind is on by default');

-- Nobody else, and no read receipts ------------------------------------------------------------

select tests.as_user(:'cal');
select is_empty('select * from public.conversations', 'a third person sees no conversation');
select is_empty('select * from public.messages', 'nor its messages');
select is_empty('select * from public.conversation_reads', 'nor anyone''s read marks');
select is(public.unread_conversations(), 0, 'and has nothing unread');
select lives_ok(format($$select public.mark_conversation_read(%L)$$, :'thread'),
  'marking someone else''s conversation read is quietly nothing');
reset role;
select tests.as_nobody();
select is((select count(*) from public.conversation_reads where user_id = :'cal'), 0::bigint,
  'nothing was written for the outsider');
select tests.as_user(:'ana');
select is((select count(*) from public.conversation_reads), 1::bigint,
  'Ana sees only her own read mark (her own, from writing), never Ben''s');
select is((select user_id from public.conversation_reads), :'ana'::uuid, 'and it is hers');
reset role;
select tests.as_nobody();

-- Limits -------------------------------------------------------------------------------------

-- A new account: 30 an hour.
select tests.as_user(:'newbie');
select public.send_friend_request(:'ana');
reset role;
select tests.as_user(:'ana');
select public.accept_friend_request(:'newbie');
reset role;
select tests.as_user(:'newbie');
select lives_ok(format($$select public.send_message(%L, 'n' || g) from generate_series(1, 30) g$$, :'ana'), '30 messages in an hour');
select throws_ok(format($$select public.send_message(%L, 'one more')$$, :'ana'), 'P0001', 'Too many in a short time',
  'the 31st waits');
reset role;
select tests.as_nobody();

-- Replies: to a message of the same conversation only ----------------------------------------------

select id as first_ana from public.messages where conversation_id = :'thread' and sender_id = :'ana' order by id limit 1 \gset
select tests.as_user(:'ben');
select public.send_message(:'ana', 'Answering that', :'first_ana') as answer \gset
reset role;
select tests.as_nobody();
select is((select reply_to from public.messages where id = :'answer'), :'first_ana'::bigint, 'a reply knows what it answers');
-- A message of another conversation (Ana and the new account's) can't be answered from here.
select id as elsewhere from public.messages where sender_id = :'newbie' order by id limit 1 \gset
select tests.as_user(:'ben');
select throws_ok(format($$select public.send_message(%L, 'Sneaky', %s)$$, :'ana', :'elsewhere'), 'P0001', 'Not in this conversation',
  'nor one from someone else''s conversation');
reset role;
select tests.as_nobody();

-- Suspended: reading stays, writing stops.
select tests.as_user(:'mod');
select public.suspend_account(:'ben', now() + interval '1 day', 'Rude in messages', false, 'harassment');
reset role;
select tests.as_user(:'ben');
select is((select count(*) from public.messages), 5::bigint, 'a suspended account still reads');
select throws_ok(format($$select public.send_message(%L, 'Still here')$$, :'ana'), 'P0001', 'Account suspended',
  'but can''t write');
reset role;
select tests.as_user(:'mod');
select public.unsuspend_account(:'ben', 'Lifted');
reset role;
select tests.as_nobody();

-- Reports and moderation -------------------------------------------------------------------------

select id as rude from public.messages where sender_id = :'ben' order by id desc limit 1 \gset
select max(id) as quiet from public.messages where sender_id = :'ana' \gset
select tests.as_user(:'ana');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'message', '%s', 'harassment')$$, :'rude'),
  'a message you got can be reported');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'message', '%s', 'spam')$$,
  (select id from public.messages where sender_id = :'ana' limit 1)), 'P0001', 'Nothing to report', 'not your own');
reset role;
select tests.as_user(:'cal');
select throws_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'message', '%s', 'spam')$$, :'rude'),
  'P0001', 'Nothing to report', 'nor one you can''t see');
select throws_ok(format($$select public.moderate_message(%s, true, 'x', 'harassment')$$, :'rude'), '42501', null,
  'readers can''t remove messages');
reset role;
select tests.as_user(:'mod');
select is((select count(*) from public.moderation_queue() where target_type = 'message'), 1::bigint,
  'the report is in the queue');
select throws_ok(format($$select public.moderate_message(%s, true, 'Looking', 'harassment')$$, :'quiet'), 'P0001', 'No such message',
  'an unreported message is no moderator''s business (removing would copy its text to the log)');
select throws_ok(format($$select public.moderate_message(%s, false, 'Looking')$$, :'quiet'), 'P0001', 'No such message',
  'nor to dismiss');
select is_empty('select * from public.messages', 'the thread itself stays closed to moderators');
select throws_ok(format($$select public.moderate_message(%s, true, '', 'harassment')$$, :'rude'), 'P0001', null,
  'removing needs a reason');
select lives_ok(format($$select public.moderate_message(%s, true, 'Threats', 'harassment')$$, :'rude'), 'a moderator removes it');
reset role;
select tests.as_nobody();
select is((select body from public.messages where id = :'rude'), '', 'the text is gone from the message');
select is((select moderation from public.messages where id = :'rude'), 'removed', 'marked removed');
select is((select snapshot ->> 'body' from public.moderation_actions where target_type = 'message' and target_id = :'rude'::text),
  'Answering that', 'and kept in the log');
select is((select status from public.reports where target_type = 'message'), 'resolved', 'the report is closed');
select is((select count(*) from public.notifications where recipient_id = :'ben' and kind = 'message_removed'
  and data ->> 'rule' = 'harassment' and data ->> 'reason' = 'Threats'), 1::bigint,
  'the sender gets a statement of reasons');
select is((select count(*) from public.notifications where recipient_id = :'ana' and kind = 'report_resolved'
  and data ->> 'target' = 'message'), 1::bigint, 'the reporter hears the outcome');
select tests.as_user(:'ben');
select is((select last_removed from public.conversations_page()), true, 'the list says the last line was removed');
reset role;
select tests.as_user(:'mod');
select lives_ok(format($$select public.moderate_message(%s, false, 'Looked again')$$, :'rude'), 'and restores it');
reset role;
select tests.as_nobody();
select is((select body from public.messages where id = :'rude'), 'Answering that', 'the text is back');
select is((select count(*) from public.notifications where recipient_id = :'ben' and kind = 'message_restored'), 1::bigint,
  'the sender is told');

-- Dismissing a report about a message closes it (the first report is cleared so Ana can report again).
delete from public.reports where target_type = 'message' and target_id = :'rude'::text;
select tests.as_user(:'ana');
select lives_ok(format($$insert into public.reports (reporter_id, target_type, target_id, reason) values (auth.uid(), 'message', '%s', 'spam')$$, :'rude'),
  'reported again');
reset role;
select tests.as_user(:'mod');
select lives_ok(format($$select public.dismiss_reports('message', '%s', 'Fine')$$, :'rude'), 'dismissed');
reset role;
select tests.as_nobody();
select is((select count(*) from public.reports where target_type = 'message' and status = 'open'), 0::bigint, 'nothing open');

-- Unfriending ends the sending, not the history -------------------------------------------------

select tests.as_user(:'ben');
delete from public.friends where friend_id = :'ana';
select throws_ok(format($$select public.send_message(%L, 'Still?')$$, :'ana'), 'P0001', 'Only between friends',
  'no longer friends: nothing new');
select is((select count(*) from public.messages), 5::bigint, 'the history stays for Ben');
reset role;
select tests.as_user(:'ana');
select is((select count(*) from public.messages where conversation_id = :'thread'), 5::bigint, 'and for Ana');
select throws_ok(format($$select public.send_message(%L, 'Still?')$$, :'ben'), 'P0001', 'Only between friends',
  'either way');
reset role;
select tests.as_nobody();

-- A block hides the thread from the blocker; the blocked person keeps it --------------------------

select tests.as_user(:'ana');
select public.send_friend_request(:'ben');
reset role;
select tests.as_user(:'ben');
select public.accept_friend_request(:'ana');
insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), :'ana');
select is_empty('select * from public.conversations', 'the blocker doesn''t see the conversation');
select is_empty('select * from public.messages', 'nor its messages');
select is(public.unread_conversations(), 0, 'and has no dot from it');
select throws_ok(format($$select public.send_message(%L, 'Hi')$$, :'ana'), 'P0001', 'Only between friends',
  'blocking ended the friendship');
reset role;
select tests.as_user(:'ana');
select is((select count(*) from public.messages where conversation_id = :'thread'), 5::bigint, 'the blocked person keeps the history');
select throws_ok(format($$select public.send_message(%L, 'Hi')$$, :'ben'), 'P0001', 'Only between friends',
  'and can''t write (told no more than that they aren''t friends)');
reset role;
select tests.as_user(:'ben');
delete from public.blocks where blocked_id = :'ana';
select is((select count(*) from public.conversations), 1::bigint, 'unblocking brings the thread back');
reset role;
select tests.as_nobody();

-- Deleting an account takes its conversations with it ------------------------------------------

delete from auth.users where id = :'ana';
select is((select count(*) from public.conversations where id = :'thread'), 0::bigint,
  'the conversation goes with the account');
select is((select count(*) from public.messages where id = :'rude'), 0::bigint, 'messages too');

select * from finish();
rollback;
