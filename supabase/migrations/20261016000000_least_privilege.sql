-- Least privilege for the client roles. Row-level security already decides which rows anyone
-- sees or changes; these grants make sure nothing reaches past it. supabase/tests/database
-- pins the result, so any widening has to be deliberate.

do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
  loop
    -- Truncate skips row-level security; triggers and references are never a client's business.
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.relname);
    -- Signed-out visitors only ever read.
    execute format('revoke insert, update, delete on public.%I from anon', t.relname);
  end loop;
end;
$$;

-- Tables only the database itself (or the service role) touches.
revoke all on public.moderators, public.suspended_signups, public.retired_handles
  from anon, authenticated;
revoke insert, update, delete on public.moderation_actions, public.suspensions,
  public.post_view_events, public.handle_history, public.topics, public.post_topics
  from authenticated;

-- Private to signed-in people (their own rows, by policy); never needed signed out.
revoke select on public.moderation_actions, public.post_drafts, public.notifications,
  public.reports, public.post_view_events from anon;

-- Writes no policy allows anyway.
revoke delete on public.profiles from authenticated;
revoke update on public.blocks, public.comment_likes, public.post_sections from authenticated;

-- Functions that only make sense signed in.
revoke execute on function public.delete_comment(bigint) from anon, public;
revoke execute on function public.handle_status(text) from anon, public;
revoke execute on function public.require_moderator() from anon, public;
revoke execute on function public.set_post_sections(uuid, uuid[]) from anon, public;
revoke execute on function public.following_feed(timestamptz, text, int) from anon, public;
revoke execute on function public.following_posts(timestamptz, uuid, int) from anon, public;
grant execute on function public.delete_comment(bigint) to authenticated;
grant execute on function public.handle_status(text) to authenticated;
grant execute on function public.set_post_sections(uuid, uuid[]) to authenticated;
grant execute on function public.following_feed(timestamptz, text, int) to authenticated;
grant execute on function public.following_posts(timestamptz, uuid, int) to authenticated;

-- New tables and functions start closed: a migration grants what it needs, on purpose.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, public;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
