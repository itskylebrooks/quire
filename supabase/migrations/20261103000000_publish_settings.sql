-- Publish settings, trimmed: share buttons and related posts are simply there (no switches),
-- and a blog can pin up to three posts.

alter table public.posts drop column sharing_enabled, drop column show_related;

-- Up to three pinned posts; pinning a fourth unpins the one pinned longest ago. pinned_at is the
-- database's (clients can't write it); posts pinned before it existed count as the oldest.
drop trigger posts_unpin_previous on public.posts;
drop function public.unpin_previous();
drop index public.posts_one_pinned_per_author;
alter table public.posts add column pinned_at timestamptz;

create function public.keep_three_pins() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.pinned then
    new.pinned_at := null;
  elsif tg_op = 'INSERT' or not old.pinned then
    new.pinned_at := clock_timestamp();
    -- Two pins at once (two tabs) still end with three: one at a time per writer.
    perform pg_advisory_xact_lock(hashtextextended('pins:' || new.author_id::text, 0));
    update public.posts set pinned = false, pin_color = null
      where id in (
        select id from public.posts
        where author_id = new.author_id and pinned and id <> new.id
        order by pinned_at desc nulls last
        offset 2
      );
  else
    new.pinned_at := old.pinned_at;
  end if;
  return new;
end;
$$;

create trigger posts_keep_three_pins before insert or update of pinned on public.posts
  for each row execute function public.keep_three_pins();
