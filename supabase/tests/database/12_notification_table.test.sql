-- The daily email about things not seen in the app: comments and replies, and mentions, each
-- switched on or off on its own.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('nt-ada') as ada \gset
select tests.user('nt-bea') as bea \gset
select tests.post(:'ada', 'nt-post') as post \gset

select ok((select email_mentions from public.account_settings where user_id = :'ada'),
  'mentions by email are on for a new account');

update public.account_settings set email_activity = false, email_mentions = true, activity_emailed_at = null
  where user_id = :'ada';
insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at) values
  (:'ada', :'bea', 'comment', :'post', now() - interval '1 hour', now() - interval '1 hour'),
  (:'ada', :'bea', 'mention', :'post', now() - interval '1 hour', now() - interval '1 hour');

select tests.as_service();
create temp table claimed as select * from public.claim_activity_emails(50);
reset role;
select tests.as_nobody();
select results_eq(format($$select jsonb_path_query_array(items, '$[*].kind') from claimed where user_id = %L$$, :'ada'),
  $$values ('["mention"]'::jsonb)$$, 'with only mentions on, the email lists the mention and not the comment');

-- Both off: no email at all.
update public.account_settings set email_mentions = false, activity_emailed_at = null where user_id = :'ada';
select tests.as_service();
select is_empty(format($$select 1 from public.claim_activity_emails(50) where user_id = %L$$, :'ada'),
  'with both off, nothing is sent');
reset role;
select tests.as_nobody();

-- People change their own switches, nobody else's.
select tests.as_user(:'bea');
update public.account_settings set email_mentions = true where user_id = :'ada';
reset role;
select tests.as_nobody();
select ok(not (select email_mentions from public.account_settings where user_id = :'ada'),
  'someone else can''t switch your mentions email back on');

select * from finish();
rollback;
