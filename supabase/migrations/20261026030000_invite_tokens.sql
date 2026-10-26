-- Secret invite links. The link used to be /@you/invite, which anyone who knew a handle could
-- open; while Quire is invite-only that is no gate at all. Now each account has one link with a
-- random 128-bit token that lasts 7 days and admits 20 people. The app makes the token and sends
-- the database a hash (what the link is looked up by) and an encrypted copy (to show the link
-- again); the database never sees the token itself. "New link" replaces the old one, which is
-- how a link is taken back. Who invited whom is recorded on the profile, so a ring of accounts
-- leads back to one inviter.

alter table public.profiles add column invited_by uuid references public.profiles (id) on delete set null;

create table public.invite_links (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_enc text not null check (char_length(token_enc) <= 200),
  expires_at timestamptz not null,
  uses int not null default 0 check (uses >= 0),
  created_at timestamptz not null default now()
);

alter table public.invite_links enable row level security;
-- No policies and no grants: only the functions below read or write it.
revoke all on public.invite_links from anon, authenticated;

-- Who may invite: an account with its handle chosen, not suspended, and not Quire's own (which
-- takes no friend requests).
create function public.can_invite(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user
      and not p.official
      and not public.is_placeholder_handle(p.handle::text)
      and not public.is_suspended(p.id)
  );
$$;
revoke execute on function public.can_invite(uuid) from public, anon, authenticated;

-- A new link, replacing any old one: the database sets the week and starts the count at zero.
create function public.set_invite_link(p_hash text, p_enc text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  until timestamptz := now() + interval '7 days';
begin
  if me is null or not public.can_invite(me) then
    raise exception 'Not allowed to invite' using errcode = '42501';
  end if;
  insert into public.invite_links (profile_id, token_hash, token_enc, expires_at)
  values (me, p_hash, p_enc, until)
  on conflict (profile_id) do update
    set token_hash = excluded.token_hash, token_enc = excluded.token_enc,
        expires_at = excluded.expires_at, uses = 0, created_at = now();
  return until;
end;
$$;
revoke execute on function public.set_invite_link(text, text) from public, anon;
grant execute on function public.set_invite_link(text, text) to authenticated;

-- Your own link, while it still works.
create function public.my_invite_link()
returns table (token_enc text, expires_at timestamptz, uses int)
language sql stable security definer set search_path = '' as $$
  select l.token_enc, l.expires_at, l.uses
  from public.invite_links l
  where l.profile_id = (select auth.uid()) and l.expires_at > now() and l.uses < 20;
$$;
revoke execute on function public.my_invite_link() from public, anon;
grant execute on function public.my_invite_link() to authenticated;

-- Who a link is from, if it still works: not expired, under 20 joins, its owner still allowed
-- to invite. The invite page asks this, signed out.
create function public.invite_link_inviter(p_hash text) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.profile_id
  from public.invite_links l
  where l.token_hash = p_hash and l.expires_at > now() and l.uses < 20
    and public.can_invite(l.profile_id);
$$;
revoke execute on function public.invite_link_inviter(text) from public;
grant execute on function public.invite_link_inviter(text) to anon, authenticated;

-- Joining through a link, once the account has its handle: counts the use (the cap holds under
-- concurrent joins, the row is locked), records who invited, and asks them to be friends the way
-- join_by_invite always did. A link that stopped working in the meantime raises.
create function public.redeem_invite(p_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  inviter uuid;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  update public.invite_links l set uses = l.uses + 1
  where l.token_hash = p_hash and l.expires_at > now() and l.uses < 20
    and l.profile_id <> me and public.can_invite(l.profile_id)
  returning l.profile_id into inviter;
  if inviter is null then
    raise exception 'This invite link no longer works' using errcode = 'P0001', hint = 'invite_gone';
  end if;
  update public.profiles set invited_by = inviter where id = me and invited_by is null;
  return public.join_by_invite(inviter);
end;
$$;
revoke execute on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;
