-- Choosing a handle (and a name, and topics) is the first thing an account does, and nothing can
-- be skipped: the app sends a new account to /welcome from every page. The temporary handle given
-- at sign-up still exists (the profile is made then, and handles are required), but nothing goes
-- out under it: no posts, comments, reactions, follows, recommendations, likes or reports until a
-- real handle is chosen. Its blog page doesn't exist either (the app answers 404).
create function public.guard_handle_chosen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  row jsonb := to_jsonb(new);
  actor uuid := (row ->> tg_argv[0])::uuid;
begin
  if public.is_service_role() then
    return new;
  end if;
  -- A post only counts once it goes out; drafts are the writer's own. (Read through jsonb: the
  -- other tables have no status.)
  if tg_table_name = 'posts'
     and (row ->> 'status' = 'draft' or actor is distinct from (select auth.uid())) then
    return new;
  end if;
  if public.is_placeholder_handle((select handle::text from public.profiles where id = actor)) then
    raise exception 'Choose a handle first' using errcode = 'P0001', hint = 'handle_needed';
  end if;
  return new;
end;
$$;

create trigger posts_handle_chosen before insert or update of status on public.posts
  for each row execute function public.guard_handle_chosen('author_id');
create trigger comments_handle_chosen before insert on public.comments
  for each row execute function public.guard_handle_chosen('author_id');
create trigger reactions_handle_chosen before insert on public.reactions
  for each row execute function public.guard_handle_chosen('user_id');
create trigger follows_handle_chosen before insert on public.follows
  for each row execute function public.guard_handle_chosen('follower_id');
create trigger reposts_handle_chosen before insert on public.reposts
  for each row execute function public.guard_handle_chosen('user_id');
create trigger comment_likes_handle_chosen before insert on public.comment_likes
  for each row execute function public.guard_handle_chosen('user_id');
create trigger reports_handle_chosen before insert on public.reports
  for each row execute function public.guard_handle_chosen('reporter_id');
