-- Days are the reader's: same-day notifications and the Stats periods split at midnight where the
-- reader is. An unknown time zone falls back to UTC.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('rd-writer') as writer \gset
select tests.user('rd-ann') as ann \gset
select tests.user('rd-bob') as bob \gset
select tests.post(:'writer', 'rd-post') as post \gset
delete from public.notifications where recipient_id = :'writer';

-- Two reactions an hour apart: 21:30 and 22:30 UTC, the same day in UTC, but either side of
-- midnight in Berlin (UTC+2 in October).
insert into public.notifications (recipient_id, actor_id, kind, post_id, emoji, created_at, visible_at) values
  (:'writer', :'ann', 'reaction', :'post', '❤️', '2026-10-05 21:30+00', '2026-10-05 21:30+00'),
  (:'writer', :'bob', 'reaction', :'post', '🔥', '2026-10-05 22:30+00', '2026-10-05 22:30+00');

select tests.as_user(:'writer');
select is((select count(*)::int from public.notification_groups('likes', 30)), 1,
  'in UTC (the default), one entry for the day');
select is((select count(*)::int from public.notification_groups('likes', 30, 'UTC')), 1, 'the same, asked for');
select is((select count(*)::int from public.notification_groups('likes', 30, 'Europe/Berlin')), 2,
  'in Berlin they fall on two days, so two entries');
select is((select count(*)::int from public.notification_groups('likes', 30, 'America/New_York')), 1,
  'in New York both are on the evening of the 5th');
select is((select count(*)::int from public.notification_groups('likes', 30, 'Mars/Olympus_Mons')), 1,
  'an unknown zone counts as UTC');

-- Stats run up to the writer's own today.
select is(((public.writer_stats(7, 'Pacific/Kiritimati') -> 'daily' -> -1) ->> 'day')::date,
  (now() at time zone 'Pacific/Kiritimati')::date, 'the chart ends on today where the writer is (UTC+14)');
select is(((public.writer_stats(7, 'Pacific/Pago_Pago') -> 'daily' -> -1) ->> 'day')::date,
  (now() at time zone 'Pacific/Pago_Pago')::date, 'and where it''s still yesterday (UTC-11)');
select is(jsonb_array_length(public.writer_stats(7, 'Europe/Berlin') -> 'daily'), 7, 'seven days for a week');
select is(((public.writer_stats(7, 'nonsense') -> 'daily' -> -1) ->> 'day')::date,
  (now() at time zone 'UTC')::date, 'nonsense counts as UTC');
reset role;

select * from finish();
rollback;
