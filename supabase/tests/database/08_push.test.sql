-- Web Push: devices are private, only browsers' push services are accepted, preferences are
-- your own, and the sender claims each notification exactly once.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('push-pia') as pia \gset
select tests.user('push-quinn') as quinn \gset
create temp table device (endpoint text);
insert into device values ('https://fcm.googleapis.com/fcm/send/device-one');
grant select on device to authenticated, anon;

-- Registering devices ------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$select public.register_push_subscription('https://fcm.googleapis.com/fcm/send/x', 'BPxk0123456789abcdefghij', 'auth-0123456')$$,
  '42501', null, 'signed out: no devices');

select tests.as_user(:'pia');
select lives_ok($$select public.register_push_subscription((select endpoint from device), 'BPxk0123456789abcdefghij', 'auth-0123456', 'Firefox')$$,
  'a signed-in person registers a device');
select is((select count(*) from public.push_subscriptions), 1::bigint, 'and sees it');
select lives_ok(format($$select public.register_push_subscription(%L, 'BPxk0123456789abcdefghij', 'auth-0123456')$$, e), 'accepts ' || e)
  from unnest(array[
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/QGZ1'
  ]) as e;
select throws_ok(format($$select public.register_push_subscription(%L, 'BPxk0123456789abcdefghij', 'auth-0123456')$$, e),
  '22023', null, 'refuses ' || e)
  from unnest(array[
    'http://fcm.googleapis.com/fcm/send/x',
    'https://fcm.googleapis.com.evil.example/x',
    'https://evil.example/fcm.googleapis.com/x',
    'http://127.0.0.1:9000/push',
    'http://169.254.169.254/latest/meta-data/'
  ]) as e;
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://fcm.googleapis.com/fcm/send/direct', 'BPxk0123456789abcdefghij', 'auth-0123456')$$,
  '42501', null, 'devices are only registered through the checking function');

-- Private to their owner -------------------------------------------------------------------------------

select tests.as_user(:'quinn');
select is((select count(*) from public.push_subscriptions), 0::bigint, 'nobody sees someone else''s devices');
delete from public.push_subscriptions;
select tests.as_user(:'pia');
select is((select count(*) from public.push_subscriptions where endpoint = (select endpoint from device)), 1::bigint,
  'nobody removes someone else''s device');
select throws_ok($$update public.push_subscriptions set user_id = gen_random_uuid()$$, '42501', null, 'devices can''t be rewritten');

-- A shared browser moves to whoever turns notifications on.
select tests.as_user(:'quinn');
select public.register_push_subscription((select endpoint from device), 'BPxk0123456789abcdefghij', 'auth-0123456');
select is((select count(*) from public.push_subscriptions where endpoint = (select endpoint from device)), 1::bigint,
  'the device moves to the account now using it');
select tests.as_user(:'pia');
select is((select count(*) from public.push_subscriptions where endpoint = (select endpoint from device)), 0::bigint,
  'and leaves the previous one');

-- At most 20 devices; the oldest go.
select tests.as_user(:'quinn');
do $$
begin
  for i in 1..25 loop
    perform public.register_push_subscription('https://fcm.googleapis.com/fcm/send/many-' || i, 'BPxk0123456789abcdefghij', 'auth-0123456');
  end loop;
end;
$$;
select is((select count(*) from public.push_subscriptions), 20::bigint, 'at most twenty devices each');
select is((select count(*) from public.push_subscriptions where endpoint like '%many-25'), 1::bigint, 'keeping the newest');

-- Preferences -----------------------------------------------------------------------------------------

select tests.as_user(:'pia');
select lives_ok($$update public.profiles set push_kinds = array['mention'] where id = auth.uid()$$, 'people choose what to get pushed');
select throws_ok($$update public.profiles set push_kinds = array['everything'] where id = auth.uid()$$, '23514', null, 'only known kinds');
select tests.as_user(:'quinn');
update public.profiles set push_kinds = array['reaction'] where id = :'pia';
reset role;
select tests.as_nobody();
select is((select push_kinds from public.profiles where id = :'pia'), array['mention'], 'nobody changes someone else''s preferences');

-- The outbox ----------------------------------------------------------------------------------------------

select tests.as_user(:'pia');
select throws_ok('select * from public.claim_push_batch()', '42501', null, 'only the server sends');
select throws_ok($$update public.notifications set pushed_at = null$$, '42501', null, 'nobody marks notifications for resending');

reset role;
select tests.as_nobody();
insert into public.follows (follower_id, followee_id) values (:'quinn', :'pia');
insert into public.notifications (recipient_id, actor_id, kind, visible_at)
values (:'pia', :'quinn', 'mention', now() + interval '1 hour');
select tests.as_service();
create temp table first_claim as select * from public.claim_push_batch(500);
select ok(exists (select 1 from first_claim where recipient_id = :'pia' and kind = 'follow'), 'a new notification is due');
select ok(not exists (select 1 from first_claim where recipient_id = :'pia' and kind = 'mention'), 'one that becomes visible later waits');
select is((select count(*) from public.claim_push_batch(500) where recipient_id = :'pia'), 0::bigint, 'each is handed out once');
reset role;
select tests.as_nobody();
select ok((select pushed_at is not null from public.notifications where recipient_id = :'pia' and kind = 'follow'), 'and marked');

select * from finish();
rollback;
