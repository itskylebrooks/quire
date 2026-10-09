-- Web Push: people's devices, which kinds of notification they want pushed, and an outbox the
-- sender (src/features/push/dispatch.ts) drains.

-- Devices -----------------------------------------------------------------------------------------

-- Browsers' push services. Endpoints anywhere else are refused, so the server can never be
-- pointed at an arbitrary address (it POSTs to every endpoint it sends to).
create function public.is_push_service(p_endpoint text) returns boolean
language sql immutable set search_path = '' as $$
  select p_endpoint ~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/';
$$;

create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index push_subscriptions_by_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
create policy "people see their devices" on public.push_subscriptions for select
  using ((select auth.uid()) = user_id);
create policy "people remove their devices" on public.push_subscriptions for delete
  using ((select auth.uid()) = user_id);
grant select, delete on public.push_subscriptions to authenticated;

-- A device signs up for the signed-in person. A device that belonged to another account (a
-- shared browser) moves to this one. At most 20 devices each; the oldest drop off.
create function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.is_push_service(p_endpoint) then
    raise exception 'Not a browser push service' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (me, p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent, ''), 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
  delete from public.push_subscriptions
  where id in (
    select id from public.push_subscriptions where user_id = me
    order by created_at desc, id desc offset 20
  );
end;
$$;

grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;

-- What to push --------------------------------------------------------------------------------------

-- Reactions and likes are off by default (they're many and small); moderation notices always go.
alter table public.profiles add column push_kinds text[] not null
  default array['comment', 'reply', 'mention', 'follow', 'repost', 'new_post']
  check (push_kinds <@ array['comment', 'reply', 'mention', 'follow', 'repost', 'new_post', 'reaction', 'comment_like']);
grant update (push_kinds) on public.profiles to authenticated;

-- The outbox ---------------------------------------------------------------------------------------

-- When a notification was handed to the sender (null: not yet). Nothing from before goes out.
alter table public.notifications add column pushed_at timestamptz;
update public.notifications set pushed_at = now();
create index notifications_unpushed on public.notifications (visible_at, id) where pushed_at is null;

-- The sender takes what's due, once: concurrent senders never get the same notification.
create function public.claim_push_batch(p_limit int default 100)
returns table (
  id bigint,
  recipient_id uuid,
  actor_id uuid,
  kind text,
  post_id uuid,
  comment_id bigint,
  emoji text,
  data jsonb,
  read_at timestamptz,
  visible_at timestamptz
)
language sql security definer set search_path = '' as $$
  with due as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.visible_at <= now()
    order by n.visible_at, n.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  )
  update public.notifications n set pushed_at = now()
  from due
  where n.id = due.id
  returning n.id, n.recipient_id, n.actor_id, n.kind, n.post_id, n.comment_id, n.emoji, n.data,
    n.read_at, n.visible_at;
$$;

revoke execute on function public.claim_push_batch(int) from public, anon, authenticated;
grant execute on function public.claim_push_batch(int) to service_role;
