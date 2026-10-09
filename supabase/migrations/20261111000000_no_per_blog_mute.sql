-- Following a blog means getting its new posts by email, as long as new-post emails are on at
-- all (Settings → Notifications). The switch per blog goes: the envelope next to Follow, the
-- list of muted blogs in Settings, and the "stop emails from this blog" link in each email
-- (that link now stops new-post emails altogether).

create or replace function public.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  goes_live_at timestamptz;
begin
  if new.announced_at is not null then
    if old.status = 'scheduled' and old.scheduled_at > now() then
      if new.status = 'scheduled' and new.scheduled_at is distinct from old.scheduled_at then
        update public.notifications set visible_at = new.scheduled_at, created_at = new.scheduled_at
        where kind = 'new_post' and post_id = new.id;
        update public.post_email_queue set send_after = new.scheduled_at
        where post_id = new.id and sent_at is null;
      elsif new.status = 'draft' then
        delete from public.notifications where kind = 'new_post' and post_id = new.id;
        delete from public.post_email_queue where post_id = new.id and sent_at is null;
        new.announced_at := null;
      end if;
    end if;
    -- Made Friends-only after it was announced: take it back from everyone else.
    if new.audience = 'friends' and old.audience = 'public' then
      delete from public.notifications n
      where n.kind = 'new_post' and n.post_id = new.id
        and not public.is_friend(new.author_id, n.recipient_id);
      delete from public.post_email_queue q
      where q.post_id = new.id and q.sent_at is null
        and (q.subscriber_id is not null or not public.is_friend(new.author_id, q.recipient_id));
    end if;
    return new;
  end if;

  if new.status not in ('published', 'scheduled') then
    return new;
  end if;
  goes_live_at := case when new.status = 'scheduled' then new.scheduled_at else now() end;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, created_at, visible_at)
  select f.follower_id, new.author_id, 'new_post', new.id, goes_live_at, goes_live_at
  from public.follows f
  join public.profiles r on r.id = f.follower_id
  where f.followee_id = new.author_id
    and r.notify_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id));
  insert into public.post_email_queue (recipient_id, post_id, send_after)
  select f.follower_id, new.id, goes_live_at
  from public.follows f
  join public.account_settings s on s.user_id = f.follower_id
  where f.followee_id = new.author_id
    and s.email_new_posts
    and not public.is_blocked(f.follower_id, new.author_id)
    and (new.audience = 'public' or public.is_friend(new.author_id, f.follower_id))
  on conflict do nothing;
  -- Email-only subscribers have no account, so never a place on a friends list.
  if new.audience = 'public' then
    insert into public.post_email_queue (subscriber_id, post_id, send_after)
    select es.id, new.id, goes_live_at
    from public.email_subscribers es
    where es.author_id = new.author_id and es.confirmed_at is not null
    on conflict do nothing;
  end if;
  new.announced_at := now();
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.claim_post_emails(p_limit integer DEFAULT 100)
 RETURNS TABLE(id bigint, deliver boolean, email text, locale text, recipient_id uuid, subscriber_id uuid, post_id uuid, post_title text, post_slug text, post_excerpt text, author_id uuid, author_handle text, author_name text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with due as (
    select q.id from public.post_email_queue q
    where q.sent_at is null and q.send_after <= now()
    order by q.send_after, q.id
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  ),
  claimed as (
    update public.post_email_queue q set sent_at = now()
    from due where q.id = due.id
    returning q.id, q.recipient_id, q.subscriber_id, q.post_id, q.send_after
  ),
  checked as (
    select c.*, p.title, p.slug, p.excerpt, p.author_id, a.handle::text as author_handle,
      a.display_name,
      coalesce(u.email::text, es.email::text) as email,
      coalesce(s.locale, es.locale) as locale,
      c.send_after > now() - interval '2 days'
        and case
          when c.recipient_id is not null then
            public.post_is_live(p)
            and public.can_view_post(p, c.recipient_id)
            and s.email_new_posts
            and u.email is not null
            and not public.is_suspended(c.recipient_id)
            and exists (select 1 from public.follows f where f.follower_id = c.recipient_id and f.followee_id = p.author_id)
            and not public.is_blocked(c.recipient_id, p.author_id)
            and not public.is_blocked(p.author_id, c.recipient_id)
          else public.post_is_listed(p) and es.confirmed_at is not null
        end as allowed
    from claimed c
    join public.posts p on p.id = c.post_id
    join public.profiles a on a.id = p.author_id
    left join public.account_settings s on s.user_id = c.recipient_id
    left join auth.users u on u.id = c.recipient_id
    left join public.email_subscribers es on es.id = c.subscriber_id
  ),
  ranked as (
    select k.*,
      row_number() over (partition by k.recipient_id, k.subscriber_id, k.allowed order by k.send_after, k.id) as nth,
      (select count(*) from public.post_email_queue e
        where e.delivered and e.sent_at > now() - interval '1 day'
          and e.recipient_id is not distinct from k.recipient_id
          and e.subscriber_id is not distinct from k.subscriber_id) as earlier
    from checked k
  )
  select r.id, r.allowed and r.earlier + r.nth <= 10, r.email, coalesce(r.locale, 'en'),
    r.recipient_id, r.subscriber_id, r.post_id, r.title, r.slug, r.excerpt, r.author_id,
    r.author_handle, nullif(r.display_name, '')
  from ranked r;
$function$;

-- What goes in someone's digest: new posts from blogs they follow (up to ten), and the week's
-- trending posts they haven't seen there (up to five). Nothing from anyone they blocked or who
-- blocked them, and nothing of their own.
create or replace function public.digest_posts(p_user uuid, p_since timestamptz, p_following boolean, p_trending boolean)
returns table (
  section text,
  post_id uuid,
  title text,
  slug text,
  excerpt text,
  author_handle text,
  author_name text,
  live_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with followed as (
    select l.id, l.title, l.slug, l.excerpt, l.author_id, l.live_at
    from public.listed_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = p_user
    where p_following and l.live_at >= p_since
      and not public.is_blocked(p_user, l.author_id)
      and not public.is_blocked(l.author_id, p_user)
    order by l.view_count desc, l.live_at desc
    limit 10
  ),
  trending as (
    select t.id, t.title, t.slug, t.excerpt, t.author_id, t.live_at
    from public.trending_posts t
    where p_trending and t.live_at >= now() - interval '7 days'
      and t.author_id <> p_user
      and t.id not in (select id from followed)
      and not public.is_blocked(p_user, t.author_id)
      and not public.is_blocked(t.author_id, p_user)
    order by t.score desc
    limit 5
  )
  select x.section, x.id, x.title, x.slug, x.excerpt, a.handle::text, nullif(a.display_name, ''), x.live_at
  from (
    select 'following' as section, f.*, 0 as part from followed f
    union all
    select 'trending', t.*, 1 from trending t
  ) x
  join public.profiles a on a.id = x.author_id
  order by x.part, x.live_at desc;
$$;

drop table public.email_muted_blogs;
