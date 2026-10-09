-- Email-only subscribers, retries, where readers come from, drafts kept private and the daily
-- replies email: all server-side, nothing a client can reach that it shouldn't.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('sub-ada') as ada \gset
select tests.user('sub-bea') as bea \gset
insert into public.follows (follower_id, followee_id) values (:'bea', :'ada');

-- Subscribers are the server's --------------------------------------------------------------------

select tests.as_user(:'bea');
select throws_ok($$select * from public.email_subscribers$$, '42501', null, 'nobody reads the subscriber list');
select throws_ok(format($$insert into public.email_subscribers (author_id, email) values (%L, 'x@y.z')$$, :'ada'), '42501', null, 'nor adds to it');
select is(public.email_subscriber_count(:'ada'), 0, 'someone else''s subscriber count reads as zero');
reset role;
select tests.as_nobody();

insert into public.email_subscribers (author_id, email, locale, confirmed_at) values (:'ada', 'Reader@Example.com', 'de', now());
insert into public.email_subscribers (author_id, email) values (:'ada', 'waiting@example.com');
select throws_ok(format($$insert into public.email_subscribers (author_id, email) values (%L, 'reader@example.com')$$, :'ada'), '23505', null, 'an address subscribes to a blog once (case doesn''t matter)');
select throws_ok(format($$insert into public.email_subscribers (author_id, email) values (%L, 'not an address')$$, :'ada'), '23514', null, 'and has to look like an address');
select tests.as_user(:'ada');
select is(public.email_subscriber_count(:'ada'), 1, 'the writer sees how many confirmed subscribers they have');
reset role;
select tests.as_nobody();

-- A new post is queued for confirmed subscribers (and followers), not for the unconfirmed.
select tests.as_user(:'ada');
select tests.post(:'ada', 'sub-first') as first \gset
reset role;
select tests.as_nobody();
select is((select count(*) from public.post_email_queue where post_id = :'first' and subscriber_id is not null), 1::bigint, 'one email per confirmed subscriber');
select is((select count(*) from public.post_email_queue where post_id = :'first' and recipient_id = :'bea'), 1::bigint, 'and the follower');

select tests.as_service();
create temp table claimed as select * from public.claim_post_emails(500);
select results_eq(format($$select deliver, email, locale from claimed where post_id = %L and subscriber_id is not null$$, :'first'),
  $$values (true, 'Reader@Example.com', 'de')$$, 'the subscriber''s email goes out (as they typed it), in their language');
reset role;
select tests.as_nobody();

-- Retries: a failed send comes back later, and gives up after five tries.
select id as qid from public.post_email_queue where post_id = :'first' and recipient_id = :'bea' \gset
select tests.as_service();
select public.release_post_emails(array[:'qid'::bigint]);
reset role;
select tests.as_nobody();
select ok((select sent_at is null and attempts = 1 and send_after between now() + interval '9 minutes' and now() + interval '11 minutes'
  from public.post_email_queue where id = :'qid'), 'a failed email is back in the queue, ten minutes on');
update public.post_email_queue set attempts = 4, sent_at = now() where id = :'qid';
select tests.as_service();
select public.release_post_emails(array[:'qid'::bigint]);
reset role;
select tests.as_nobody();
select ok((select sent_at is not null from public.post_email_queue where id = :'qid'), 'after the last try it stays sent (given up)');
update public.account_settings set digest_following = true, digest_next_at = now() + interval '5 days' where user_id = :'bea';
select tests.as_service();
select public.retry_digests(array[:'bea'::uuid]);
reset role;
select tests.as_nobody();
select ok((select digest_next_at < now() + interval '1 hour' from public.account_settings where user_id = :'bea'), 'a failed digest is retried within the hour');

-- Where readers come from ---------------------------------------------------------------------------

select tests.as_service();
select ok(public.record_view(:'first', 'viewer-a-0123456789abcd', 'search'), 'a view records its source');
select ok(public.record_view(:'first', 'viewer-b-0123456789abcd', 'email'), 'another');
select ok(public.record_view(:'first', 'viewer-c-0123456789abcd'), 'the default is direct');
reset role;
select tests.as_nobody();
select throws_ok($$insert into public.post_view_events (post_id, viewer, source) values (gen_random_uuid(), 'viewer-d-0123456789abcd', 'carrier pigeon')$$, '23514', null, 'only known sources');
select tests.as_user(:'ada');
select is(public.writer_stats(7) -> 'sources', '{"email": 1, "search": 1, "direct": 1}'::jsonb, 'stats break views down by source');
select is((public.writer_stats(7) ->> 'subscribers')::int, 1, 'and count email subscribers');
reset role;
select tests.as_nobody();

-- Drafts aren't shared ----------------------------------------------------------------------------------

select hasnt_column('public', 'posts', 'share_key', 'there is no key that opens a draft to others');

-- The daily replies email ----------------------------------------------------------------------------------

update public.account_settings set email_activity = true where user_id = :'ada';
select tests.as_user(:'bea');
insert into public.comments (post_id, author_id, body) values (:'first', :'bea', 'A thought.');
reset role;
select tests.as_nobody();
select tests.as_service();
select is((select count(*) from public.claim_activity_emails() where user_id = :'ada'), 0::bigint, 'a reply from a moment ago isn''t emailed yet (they may be reading)');
reset role;
select tests.as_nobody();
update public.notifications set visible_at = now() - interval '20 minutes' where recipient_id = :'ada' and kind = 'comment';
select tests.as_service();
create temp table activity as select * from public.claim_activity_emails();
select is((select count(*) from activity where user_id = :'ada'), 1::bigint, 'later it is');
select is((select items -> 0 ->> 'kind' from activity where user_id = :'ada'), 'comment', 'with what was said');
select is((select count(*) from public.claim_activity_emails() where user_id = :'ada'), 0::bigint, 'once a day at most');
reset role;
select tests.as_nobody();
update public.notifications set read_at = now() where recipient_id = :'ada';
update public.account_settings set activity_emailed_at = now() - interval '2 days' where user_id = :'ada';
select tests.as_service();
select is((select count(*) from public.claim_activity_emails() where user_id = :'ada'), 0::bigint, 'nothing unread, nothing sent');
reset role;
select tests.as_nobody();
select tests.as_user(:'ada');
select throws_ok('select * from public.claim_activity_emails()', '42501', null, 'the server''s alone');

select * from finish();
rollback;
