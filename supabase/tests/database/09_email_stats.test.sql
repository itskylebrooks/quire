-- Private settings stay private, new-post emails go only to followers who want them (once, and
-- never past a block), digests come weekly, and writers see only their own numbers.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('mail-ada') as ada \gset
select tests.user('mail-bea') as bea \gset
select tests.user('mail-cid') as cid \gset
select tests.user('mail-dee') as dee \gset
select tests.user('mail-eve') as eve \gset
insert into public.follows (follower_id, followee_id)
values (:'bea', :'ada'), (:'cid', :'ada'), (:'dee', :'ada'), (:'eve', :'ada');
insert into public.blocks (blocker_id, blocked_id) values (:'ada', :'eve');

-- Settings ----------------------------------------------------------------------------------------

select ok((select email_new_posts from public.account_settings where user_id = :'bea'),
  'new accounts start with new-post emails on');

select tests.as_user(:'bea');
select is((select count(*) from public.account_settings), 1::bigint, 'people see only their own settings');
select lives_ok($$update public.account_settings set locale = 'ru' where user_id = auth.uid()$$, 'and choose their language');
select throws_ok($$update public.account_settings set locale = 'xx' where user_id = auth.uid()$$, '23514', null, 'only supported languages');
select throws_ok($$update public.account_settings set digest_next_at = now() where user_id = auth.uid()$$, '42501', null,
  'nobody schedules their own digest');
update public.account_settings set email_new_posts = false where user_id = :'cid';
select lives_ok($$insert into public.email_muted_blogs (user_id, author_id) values (auth.uid(), (select id from public.profiles where handle = 'mail-eve'))$$,
  'people mute a blog for themselves');
select throws_ok(format($$insert into public.email_muted_blogs (user_id, author_id) values (%L, %L)$$, :'cid', :'eve'), '42501', null,
  'but not for anyone else');
delete from public.email_muted_blogs where author_id = :'eve';
select throws_ok('select * from public.post_email_queue', '42501', null, 'the outbox is the server''s');
select throws_ok('select * from public.claim_post_emails()', '42501', null, 'only the server claims emails');
select throws_ok('select * from public.claim_digests()', '42501', null, 'and digests');
select throws_ok(format('select * from public.digest_posts(%L, now(), true, true)', :'cid'), '42501', null,
  'nobody reads someone else''s digest');

select tests.as_anon();
select throws_ok('select * from public.account_settings', '42501', null, 'signed out: no settings at all');

reset role;
select tests.as_nobody();
select ok((select email_new_posts from public.account_settings where user_id = :'cid'), 'nobody changes someone else''s settings');
select is((select count(*) from public.email_muted_blogs where user_id = :'bea'), 0::bigint, 'muting can be undone');

-- Mute and opt out for this test's followers: Cid mutes Ada, Dee turned new-post emails off.
insert into public.email_muted_blogs (user_id, author_id) values (:'cid', :'ada');
update public.account_settings set email_new_posts = false where user_id = :'dee';

-- New-post emails ----------------------------------------------------------------------------------

select tests.as_user(:'ada');
select tests.post(:'ada', 'mail-first') as first \gset
reset role;
select tests.as_nobody();
select set_eq(format('select recipient_id from public.post_email_queue where post_id = %L', :'first'),
  format('select %L::uuid', :'bea'),
  'a new post is queued for followers who want it: not the muted, the opted out or the blocked');

select tests.as_user(:'ada');
select tests.post(:'ada', 'mail-later', 'scheduled') as later \gset
reset role;
select tests.as_nobody();
select ok((select send_after > now() from public.post_email_queue where post_id = :'later'),
  'a scheduled post waits until its time');

select tests.as_service();
create temp table first_claim as select * from public.claim_post_emails(500);
reset role;
select tests.as_nobody();
select results_eq(format('select deliver, email, locale from first_claim where post_id = %L', :'first'),
  $$values (true, 'mail-bea@tests.quire', 'ru')$$,
  'the server gets the address and language to write in');
select ok(not exists (select 1 from first_claim where post_id = :'later'), 'nothing early');
select tests.as_service();
select is((select count(*) from public.claim_post_emails(500) where post_id = :'first'), 0::bigint, 'each email is handed out once');
reset role;
select tests.as_nobody();

-- Taking a scheduled post back withdraws its emails.
select tests.as_user(:'ada');
update public.posts set status = 'draft', scheduled_at = null where id = :'later';
reset role;
select tests.as_nobody();
select is((select count(*) from public.post_email_queue where post_id = :'later'), 0::bigint,
  'a withdrawn post sends nothing');

-- Things change between publishing and sending: everything is checked again.
select tests.as_user(:'ada');
select tests.post(:'ada', 'mail-second') as second \gset
reset role;
select tests.as_nobody();
delete from public.follows where follower_id = :'bea' and followee_id = :'ada';
select tests.as_service();
select is((select deliver from public.claim_post_emails(500) where post_id = :'second'), false,
  'someone who unfollowed since gets nothing');
reset role;
select tests.as_nobody();
insert into public.follows (follower_id, followee_id) values (:'bea', :'ada');

-- At most ten a day each; the rest wait for the digest.
-- (Ten posts earlier today, each emailed to Bea.)
select tests.post(:'ada', 'mail-many-' || i) from generate_series(1, 10) as i;
update public.post_email_queue q set sent_at = now() - interval '1 hour', delivered = true
from public.posts p where p.id = q.post_id and p.slug like 'mail-many-%' and q.recipient_id = :'bea';
select tests.as_user(:'ada');
select tests.post(:'ada', 'mail-eleventh') as eleventh \gset
reset role;
select tests.as_nobody();
select tests.as_service();
select is((select deliver from public.claim_post_emails(500) where post_id = :'eleventh'), false,
  'the eleventh email of the day is held back');
reset role;
select tests.as_nobody();

-- Digests -------------------------------------------------------------------------------------------

select tests.as_user(:'bea');
update public.account_settings set digest_following = true, digest_trending = true where user_id = auth.uid();
select ok((select digest_next_at > now()
  and extract(isodow from digest_next_at at time zone 'utc') = 1
  and extract(hour from digest_next_at at time zone 'utc') = 8
  from public.account_settings), 'turning the digest on schedules it for Monday morning');
update public.account_settings set digest_following = false, digest_trending = false where user_id = auth.uid();
select ok((select digest_next_at is null from public.account_settings), 'turning it off unschedules it');
update public.account_settings set digest_following = true where user_id = auth.uid();
reset role;
select tests.as_nobody();

update public.account_settings set digest_next_at = now() - interval '1 minute' where user_id = :'bea';
select tests.as_service();
create temp table digests as select * from public.claim_digests(200);
select results_eq(format('select email, locale, following, trending from digests where user_id = %L', :'bea'),
  $$values ('mail-bea@tests.quire', 'ru', true, false)$$, 'a due digest is handed to the server');
select is((select count(*) from public.claim_digests(200) where user_id = :'bea'), 0::bigint, 'once');
select ok(exists (select 1 from public.digest_posts(:'bea', now() - interval '7 days', true, false)
  where section = 'following' and post_id = :'first'), 'it holds the week''s posts from followed blogs');
select ok(not exists (select 1 from public.digest_posts(:'eve', now() - interval '7 days', true, true)
  where post_id = :'first'), 'and nothing from anyone who blocked the reader');
select ok(not exists (select 1 from public.digest_posts(:'ada', now() - interval '7 days', true, true)
  where post_id = :'first'), 'nor the reader''s own posts');
select ok(not exists (select 1 from public.digest_posts(:'cid', now() - interval '7 days', true, true)
  where post_id = :'first'), 'nor blogs the reader stopped emails from');
reset role;
select tests.as_nobody();
select ok((select digest_next_at > now() + interval '1 day' from public.account_settings where user_id = :'bea'),
  'and the next one is a week on');

-- Stats ---------------------------------------------------------------------------------------------

insert into public.post_view_events (post_id, viewer, viewed_on)
values (:'first', 'reader-one-0123456789', current_date), (:'first', 'reader-two-0123456789', current_date),
  (:'first', 'reader-one-0123456789', current_date - 40);
insert into public.reactions (post_id, user_id, emoji) values (:'first', :'bea', '🔥'), (:'first', :'ada', '❤️');

select tests.as_anon();
select throws_ok('select public.writer_stats(30)', '42501', null, 'signed out: no stats');

select tests.as_user(:'ada');
select is((public.writer_stats(30) ->> 'views')::int, 2, 'views in the period');
select is((public.writer_stats(90) ->> 'views')::int, 3, 'a longer period counts more');
select is((public.writer_stats(30) ->> 'reactions')::int, 1, 'reactions count other people only');
select is((public.writer_stats(30) ->> 'followers')::int, 3, 'followers (blocking Eve ended her follow)');
select is((public.writer_stats(3) ->> 'days')::int, 7, 'periods are at least a week');
select is((public.writer_stats(9999) ->> 'days')::int, 365, 'and at most a year');
select is(jsonb_array_length(public.writer_stats(30) -> 'daily'), 30, 'a value for every day');
select is((select (p ->> 'views')::int from jsonb_array_elements(public.writer_stats(30) -> 'posts') p
  where p ->> 'id' = :'first'), 2, 'and per post');

select tests.as_user(:'bea');
select is((public.writer_stats(30) ->> 'views')::int, 0, 'everyone sees only their own numbers');
select ok(not exists (select 1 from jsonb_array_elements(public.writer_stats(30) -> 'posts') p
  where p ->> 'id' = :'first'), 'and only their own posts');

select * from finish();
rollback;
