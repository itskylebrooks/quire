-- While Quire is invite-only, accounts come only to people already on Quire or arriving with a
-- working invite link. Asking for a sign-in code used to make an account for any address on the
-- spot (Supabase's default), so anyone could fill the table with addresses and have Quire email
-- strangers. Sign-ups through Supabase's own API are now closed (enable_signup in config.toml);
-- the app checks an address first and makes an invited person's account itself, with the service
-- role (features/auth/actions.ts).

-- Whether an address has an account. The service role only: to anyone else it would say who is
-- on Quire.
create function public.account_exists(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where lower(email) = lower(btrim(p_email)));
$$;
revoke execute on function public.account_exists(text) from public, anon, authenticated;
grant execute on function public.account_exists(text) to service_role;

-- Accounts whose sign-in code was never entered go after a week, with the empty profile they were
-- given: never confirmed (from before sign-ups closed), or made for an invited person and marked
-- `awaiting_code` (the app makes those confirmed, as Supabase sends a code to an unconfirmed
-- address only as a sign-up, which it now refuses; entering the code is what proves the address).
-- Run by the email cron (features/email/dispatch.ts).
create function public.forget_unconfirmed_accounts() returns int
language sql security definer set search_path = '' as $$
  with gone as (
    delete from auth.users
    where last_sign_in_at is null
      and created_at < now() - interval '7 days'
      and (email_confirmed_at is null or raw_app_meta_data ->> 'awaiting_code' = 'true')
    returning 1
  )
  select count(*)::int from gone;
$$;
revoke execute on function public.forget_unconfirmed_accounts() from public, anon, authenticated;
grant execute on function public.forget_unconfirmed_accounts() to service_role;
