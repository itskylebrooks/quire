-- Reading history is unlinked after 90 days ------------------------------------------------------
-- A view is one row per reader per post per day. For the first 90 days it says who (so For you
-- can lower what someone has read); after that the reader's key is replaced with a random one,
-- so the row still counts in writers' stats (up to a year) but no longer says who read what.
-- After 400 days the rows go; the totals on each post stay.

create index post_view_events_by_day on public.post_view_events (viewed_on);

create function public.forget_old_views() returns int
language plpgsql security definer set search_path = '' as $$
declare
  unlinked int;
begin
  delete from public.post_view_events where viewed_on < current_date - 400;
  update public.post_view_events
  set viewer = 'x:' || gen_random_uuid()::text
  where viewed_on < current_date - 90 and viewer not like 'x:%';
  get diagnostics unlinked = row_count;
  return unlinked;
end;
$$;
revoke execute on function public.forget_old_views() from public, anon, authenticated;
grant execute on function public.forget_old_views() to service_role;
