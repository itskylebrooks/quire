-- "New functions are callable by everyone" is a global default in Postgres, which a per-schema
-- rule (20261016000000_least_privilege.sql) can't take away. Revoke it globally, and close the
-- one function created since.
alter default privileges for role postgres revoke execute on functions from public;
revoke execute on function public.request_post_link() from public, anon, authenticated;
