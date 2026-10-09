-- Deleting an account in one transaction: keep other people's replies (see
-- prepare_account_deletion), then remove the sign-in user, which cascades through the profile
-- to posts, follows, reactions, notifications, blocks and reports. Either all of it happens or
-- none of it does. Images in storage are removed by the app server afterwards.
create function public.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.prepare_account_deletion(p_user);
  delete from auth.users where id = p_user;
  if not found then
    raise exception 'No such account';
  end if;
end;
$$;

revoke execute on function public.delete_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_account(uuid) to service_role;
