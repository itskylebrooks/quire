-- The daily email budget, and a second try for a replies email that failed.
begin;
\ir ../helpers.psql
select no_plan();

-- Budget -------------------------------------------------------------------------------------

select tests.as_service();
delete from public.email_budget;
select is(public.take_email_budget(60, 90), 60, 'what fits is granted');
select is(public.take_email_budget(50, 90), 30, 'then only what is left of the day');
select is(public.take_email_budget(10, 90), 0, 'and nothing once it''s spent');
select public.give_back_email_budget(25);
select is(public.take_email_budget(50, 90), 25, 'what wasn''t sent goes back');
select public.give_back_email_budget(1000);
select is((select sent from public.email_budget where day = (now() at time zone 'UTC')::date), 0,
  'giving back never goes below zero');
select is(public.take_email_budget(500, 0), 500, 'a limit of 0 is no budget');
select is(public.take_email_budget(0, 90), 0, 'asking for nothing gets nothing');
reset role;
select tests.as_nobody();

select tests.user('eb-ada') as ada \gset
select tests.as_user(:'ada');
select throws_ok($$select public.take_email_budget(1, 90)$$, '42501', null,
  'readers can''t spend the budget');
select throws_ok($$select public.release_activity_emails(array[(select auth.uid())])$$, '42501',
  null, 'nor put back replies emails');
select throws_ok($$select 1 from public.email_budget$$, '42501', null, 'nor read it');
reset role;
select tests.as_nobody();

-- Replies email: a failed send gets one more try ----------------------------------------------

select tests.user('eb-bea') as bea \gset
select tests.post(:'ada', 'eb-post') as post \gset
update public.account_settings
  set email_activity = true, activity_emailed_at = now() - interval '3 days', activity_retry_at = null
  where user_id = :'ada';
insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at) values
  (:'ada', :'bea', 'comment', :'post', now() - interval '1 hour', now() - interval '1 hour');

select tests.as_service();
select isnt_empty(format($$select 1 from public.claim_activity_emails(50) where user_id = %L$$, :'ada'),
  'the replies email is claimed');
select public.release_activity_emails(array[:'ada'::uuid]);
reset role;
select tests.as_nobody();
select ok((select activity_emailed_at < now() - interval '2 days' and activity_retry_at > now()
  from public.account_settings where user_id = :'ada'),
  'a failed send puts the stamp back and waits half an hour');

-- Half an hour later: the retry is due, and its items still start where they did.
update public.account_settings set activity_retry_at = now() - interval '1 minute' where user_id = :'ada';
select tests.as_service();
create temp table retried as select * from public.claim_activity_emails(50);
reset role;
select tests.as_nobody();
select results_eq(format($$select jsonb_array_length(items) from retried where user_id = %L$$, :'ada'),
  $$values (1)$$, 'the retry carries the same comment');

-- A second failure the same day: given up until tomorrow.
select tests.as_service();
select public.release_activity_emails(array[:'ada'::uuid]);
reset role;
select tests.as_nobody();
select ok((select activity_emailed_at > now() - interval '1 minute'
  from public.account_settings where user_id = :'ada'),
  'a second failure keeps the stamp, so the address isn''t tried again today');

select * from finish();
rollback;
