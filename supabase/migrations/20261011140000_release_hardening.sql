-- Hardening before launch, from a review of the whole surface.

-- Pending edits stay on their own post ------------------------------------------------------
-- The UPDATE grant covered every column, and the policy only asked whose row it was: a writer
-- could move their pending edit onto someone else's post. That post's writer could then never
-- save an edit (the row was taken, invisibly), and the next publish of that post would have
-- moved any photo the planted edit named between the public and private buckets
-- (settlePostImages reads pending edits with the service role). Only the words can change now,
-- and a changed row still has to belong to the writer's own post.
revoke update on public.post_drafts from authenticated;
grant update (title, content) on public.post_drafts to authenticated;

drop policy "authors change pending edits" on public.post_drafts;
create policy "authors change pending edits" on public.post_drafts for update
  using ((select auth.uid()) = author_id)
  with check (
    (select auth.uid()) = author_id
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

-- Comments go only through delete_comment ----------------------------------------------------
-- A plain DELETE was allowed too, and it took other people's replies with it (they cascade)
-- and left the moderation log's copy behind. delete_comment keeps a parent with replies as a
-- blank, forgets the text properly, and is what the app calls.
drop policy "comment authors and post authors delete comments" on public.comments;
revoke delete on public.comments from authenticated;

-- Views and reads on Friends posts count for friends ----------------------------------------
-- The app records views with the service role, which has no auth.uid(), so can_view_post said
-- no to every Friends post and their writers' stats stayed at zero. The app now says who the
-- reader is; signed out, nobody (public posts only), as before.
drop function public.record_view(uuid, text, text);
create function public.record_view(
  p_post_id uuid, p_viewer text, p_source text default 'direct', p_viewer_id uuid default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_live(p)
    and public.can_view_post(p, coalesce(p_viewer_id, (select auth.uid())))
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;
revoke execute on function public.record_view(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.record_view(uuid, text, text, uuid) to service_role;

-- A read is not an edit ---------------------------------------------------------------------
-- Counting a read bumped updated_at (only views were excluded), so a read moved the post in
-- the sitemap and anything else that goes by when it last changed.
drop trigger posts_touch on public.posts;
create trigger posts_touch before update on public.posts
  for each row when (
    old.view_count is not distinct from new.view_count
    and old.read_count is not distinct from new.read_count
  )
  execute function public.touch_updated_at();

-- Sizes ------------------------------------------------------------------------------------
-- A post's text had no limit at all (the app sends at most a megabyte; the API took anything).
-- Four megabytes of JSON is far beyond any essay and keeps the search index and the checks
-- that run on every save within reason.
alter table public.posts add constraint posts_content_size
  check (pg_column_size(content) <= 4 * 1024 * 1024);
alter table public.posts add constraint posts_excerpt_check
  check (char_length(excerpt) <= 1000);
alter table public.post_drafts add constraint post_drafts_content_size
  check (pg_column_size(content) <= 4 * 1024 * 1024);

-- Handles are lower-case, whoever writes them ------------------------------------------------
-- citext compares without case, so its ~ let "MiXed" through the check; the app lowercases,
-- the API didn't have to.
alter table public.profiles drop constraint profiles_handle_check;
alter table public.profiles add constraint profiles_handle_check
  check ((handle::text) ~ '^[a-z0-9_-]{3,32}$');

-- Indexes for lookups that scanned whole tables ---------------------------------------------
-- Reports by what they're about (hiding after reports, closing them, moderators opening a post).
create index reports_by_target on public.reports (target_type, target_id);
-- A scheduled post moving or going back to drafts finds its queued emails.
create index post_email_queue_by_post on public.post_email_queue (post_id) where sent_at is null;
-- Pending edits by writer (deleting an account, the export).
create index post_drafts_by_author on public.post_drafts (author_id);
-- How many follow each topic.
create index topic_follows_by_topic on public.topic_follows (topic);
-- Digests and replies emails that are due (claim_digests, claim_activity_emails).
create index account_settings_digest_due on public.account_settings (digest_next_at)
  where digest_following or digest_trending;
create index account_settings_activity_due on public.account_settings (activity_emailed_at nulls first)
  where email_activity or email_mentions;
-- Covered by follows_by_followee_time (followee_id, created_at desc).
drop index if exists public.follows_by_followee;
