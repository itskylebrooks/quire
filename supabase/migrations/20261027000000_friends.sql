-- Public or Friends. Each post is one or the other; "Friends" means the people on the writer's own
-- private list (no requests, nobody sees who is on it, a mutual follow unlocks nothing). The
-- link-only "hidden" state goes. Whether someone may see a post is now decided in one place,
-- can_view_post(post, viewer); everything that shows posts asks it, directly or through
-- post_is_listed (live and public), which is what every public list is made of.

-- Friends -------------------------------------------------------------------------------

create table public.friends (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
create index friends_friend on public.friends (friend_id);
alter table public.friends enable row level security;
-- Only the owner sees or changes their list; nobody learns who is on it, or that they are.
create policy "owners see their friends" on public.friends for select
  using ((select auth.uid()) = owner_id);
create policy "owners add friends" on public.friends for insert
  with check ((select auth.uid()) = owner_id);
create policy "owners remove friends" on public.friends for delete
  using ((select auth.uid()) = owner_id);
grant select, insert, delete on public.friends to authenticated;

create function public.is_friend(p_owner uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friends where owner_id = p_owner and friend_id = p_viewer);
$$;
revoke execute on function public.is_friend(uuid, uuid) from public, anon, authenticated;

-- Audience --------------------------------------------------------------------------------

alter table public.posts
  add column audience text not null default 'public' check (audience in ('public', 'friends'));
grant update (audience) on public.posts to authenticated;

-- Link-only posts become Friends posts (the safe side), then the state goes.
update public.posts set status = 'published', audience = 'friends' where status = 'hidden';
alter table public.posts drop constraint posts_status_check;
alter table public.posts add constraint posts_status_check
  check (status in ('draft', 'published', 'scheduled'));

-- The one check --------------------------------------------------------------------------

-- Out in the world: published (or scheduled and due), not hidden by moderators, author active.
create function public.post_is_live(p public.posts) returns boolean
language sql stable as $$
  select (p.status = 'published' or (p.status = 'scheduled' and p.scheduled_at <= now()))
    and p.moderation = 'visible'
    and not public.is_suspended(p.author_id);
$$;
grant execute on function public.post_is_live(public.posts) to anon, authenticated;

-- Whether this viewer (null: signed out) may see this post. The author always; anyone else only
-- a live post, public or with them on the writer's friends list (and not blocked by the writer).
-- A future paid tier would be one more reason to answer yes here. Internal: it takes any viewer,
-- so clients can't call it (that would tell them who is on someone's list).
create function public.can_view_post(p public.posts, p_viewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.author_id = p_viewer
    or (public.post_is_live(p)
        and (p.audience = 'public'
             or (p_viewer is not null
                 and public.is_friend(p.author_id, p_viewer)
                 and not public.is_blocked(p.author_id, p_viewer))));
$$;
revoke execute on function public.can_view_post(public.posts, uuid) from public, anon, authenticated;

-- The same, for whoever is asking. This is what row-level security uses.
create function public.post_visible_to_me(p public.posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_visible_to_me(public.posts) from public;
grant execute on function public.post_visible_to_me(public.posts) to anon, authenticated;

-- Listed: live and public. Every public list (trending, topics, search, RSS, the sitemap,
-- recommendations, email-only subscribers, suggestions) is built from this, so a Friends post
-- never reaches one of them.
create or replace function public.post_is_listed(p public.posts) returns boolean
language sql stable as $$
  select public.post_is_live(p) and p.audience = 'public';
$$;

drop policy "listed posts are public, everything else only for the author" on public.posts;
create policy "posts are visible to whoever may see them" on public.posts for select
  using (public.post_visible_to_me(posts));

-- A moderator can open a live post to review it; a Friends post only once it has been reported.
create function public.moderator_may_open(p public.posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_moderator() and p.status <> 'draft' and p.published_at <= now()
    and (p.audience = 'public'
         or exists (select 1 from public.reports r where r.target_type = 'post' and r.target_id = p.id::text));
$$;
revoke execute on function public.moderator_may_open(public.posts) from public, anon, authenticated;

create or replace function public.post_visible(p_post_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and (public.can_view_post(p, (select auth.uid())) or public.moderator_may_open(p))
  );
$$;

create or replace function public.get_post_by_slug(p_author_id uuid, p_slug text)
returns setof public.posts
language sql stable security definer set search_path = '' as $$
  select * from public.posts p
  where p.author_id = p_author_id and p.slug = p_slug
    and (public.can_view_post(p, (select auth.uid())) or public.moderator_may_open(p));
$$;

create or replace function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p join public.profiles b on b.id = p.author_id
    where p.id = p_post_id
      and public.can_view_post(p, (select auth.uid()))
      and p.status <> 'draft'
      and not public.is_blocked(p.author_id, (select auth.uid()))
      and case p_kind
        when 'comment' then p.comments_enabled and b.allow_comments
        when 'reaction' then p.reactions_enabled and b.allow_reactions
        else false
      end
  );
$$;

create or replace function public.record_view(p_post_id uuid, p_viewer text, p_source text default 'direct')
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.post_view_events (post_id, viewer, source)
  select p.id, p_viewer, coalesce(p_source, 'direct') from public.posts p
  where p.id = p_post_id and public.post_is_live(p) and public.can_view_post(p, (select auth.uid()))
  on conflict do nothing;
  if not found then
    return false;
  end if;
  update public.posts set view_count = view_count + 1 where id = p_post_id;
  return true;
end;
$$;

create or replace function public.check_report_target() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_service_role() then
    return new;
  end if;
  if new.target_type = 'post' then
    if new.target_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (
         select 1 from public.posts p
         where p.id = new.target_id::uuid and public.post_is_live(p)
           and public.can_view_post(p, (select auth.uid()))
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif new.target_type = 'comment' then
    if new.target_id !~ '^[1-9][0-9]{0,17}$'
       or not exists (
         select 1 from public.comments c
         where c.id = new.target_id::bigint and c.moderation = 'visible' and c.deleted_at is null
           and public.post_visible(c.post_id)
       ) then
      raise exception 'Nothing to report' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.profiles where id::text = new.target_id) then
    raise exception 'Nothing to report' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Saved posts, cards ------------------------------------------------------------------------

create or replace function public.post_can_be_saved(p_post uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post
      and p.author_id <> (select auth.uid())
      and public.post_is_live(p)
      and public.can_view_post(p, (select auth.uid()))
  );
$$;

create or replace function public.saved_posts_page(p_offset int, p_limit int)
returns table (
  id uuid, slug text, title text, excerpt text, preview_image_url text,
  preview_description text, status text, pinned boolean, pin_color text,
  published_at timestamptz, scheduled_at timestamptz, view_count int, author_id uuid,
  word_count int, edited_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.slug, p.title, p.excerpt, p.preview_image_url, p.preview_description, p.status,
    p.pinned, p.pin_color, p.published_at, p.scheduled_at, p.view_count, p.author_id,
    p.word_count, p.edited_at
  from public.saved_posts s
  join public.posts p on p.id = s.post_id
  where s.user_id = (select auth.uid())
    and public.post_is_live(p) and public.can_view_post(p, (select auth.uid()))
  order by s.created_at desc, p.id
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 51);
$$;

-- Cards also learn the audience, to mark Friends posts.
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (id uuid, format text, audience text, photo_count int, cover jsonb, content jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format, p.audience,
    jsonb_array_length(jsonb_path_query_array(p.content, 'strict $.** ? (@.type == "image")'))::int,
    jsonb_path_query_first(p.content, 'strict $.** ? (@.type == "image").attrs'),
    case when p.format = 'photo' then p.content end
  from public.posts p
  where p.id = any(p_ids[1:100]) and public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated;

-- Blogs and the Following feed: everything the viewer may see ----------------------------

-- Like listed_posts, Friends posts included where the viewer is on the list (row-level security
-- on posts decides; this view only keeps posts that are live).
create view public.visible_posts with (security_invoker = true) as
select p.id, p.author_id, p.slug, p.status, p.title, p.excerpt, p.preview_image_url,
  p.preview_description, p.pinned, p.pin_color, p.view_count, p.published_at, p.scheduled_at,
  p.published_at as live_at, p.search_vector, p.word_count, p.edited_at
from public.posts p
where public.post_is_live(p);
grant select on public.visible_posts to anon, authenticated;

create or replace function public.blog_posts(
  p_author_id uuid, p_section_id uuid default null, p_query text default null,
  p_exclude_pinned boolean default false, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit int default 20
) returns setof public.listed_posts
language sql stable as $$
  select l.*
  from public.visible_posts l
  where l.author_id = p_author_id
    and (p_section_id is null or exists (
      select 1 from public.post_sections s where s.post_id = l.id and s.section_id = p_section_id))
    and (p_query is null or l.search_vector @@ to_tsquery('simple', p_query))
    and (not p_exclude_pinned or not l.pinned)
    and (p_before_at is null or (l.live_at, l.id) < (p_before_at, p_before_id))
  order by l.live_at desc, l.id desc
  limit least(greatest(p_limit, 1), 50);
$$;

create or replace function public.following_feed(
  p_before_at timestamptz default null, p_before_key text default null, p_limit int default 20
) returns table (feed_at timestamptz, feed_key text, post_id uuid, reposter_id uuid, repost_comment text)
language sql stable as $$
  select * from (
    select l.live_at, 'p' || l.id::text, l.id, null::uuid, null::text
    from public.visible_posts l
    join public.follows f on f.followee_id = l.author_id and f.follower_id = (select auth.uid())
    union all
    select r.created_at, 'r' || lpad(r.id::text, 19, '0'), r.post_id, r.user_id, r.comment
    from public.reposts r
    join public.follows f on f.followee_id = r.user_id and f.follower_id = (select auth.uid())
    join public.listed_posts l on l.id = r.post_id
    where l.author_id <> (select auth.uid())
      and not exists (
        select 1 from public.blocks b
        where b.blocker_id = (select auth.uid()) and b.blocked_id = l.author_id
      )
  ) as items (feed_at, feed_key, post_id, reposter_id, repost_comment)
  where p_before_at is null or (items.feed_at, items.feed_key) < (p_before_at, p_before_key)
  order by items.feed_at desc, items.feed_key desc
  limit least(greatest(p_limit, 1), 50);
$$;

drop function public.following_posts(timestamptz, uuid, int);

-- Notifications and email go only to people who may see the post -------------------------

create or replace function public.notify(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null,
  p_comment bigint default null, p_emoji text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = p_actor or public.is_blocked(p_recipient, p_actor) then
    return;
  end if;
  -- A mention, a reply, a like on a post they can't see would give it away.
  if p_post is not null and not exists (
    select 1 from public.posts p where p.id = p_post and public.can_view_post(p, p_recipient)
  ) then
    return;
  end if;
  delete from public.notifications
  where recipient_id = p_recipient and actor_id = p_actor and kind = p_kind
    and post_id is not distinct from p_post
    and comment_id is not distinct from p_comment
    and emoji is not distinct from p_emoji;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, comment_id, emoji)
  values (p_recipient, p_actor, p_kind, p_post, p_comment, p_emoji);
end;
$$;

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
    and not exists (
      select 1 from public.email_muted_blogs m
      where m.user_id = f.follower_id and m.author_id = new.author_id
    )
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

-- The new-post email: a follower gets it if they may see the post; a subscriber only for public.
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
            and not exists (select 1 from public.email_muted_blogs m where m.user_id = c.recipient_id and m.author_id = p.author_id)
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

-- The daily replies email: only posts the recipient may still see.
CREATE OR REPLACE FUNCTION public.claim_activity_emails(p_limit integer DEFAULT 50)
 RETURNS TABLE(user_id uuid, email text, locale text, items jsonb)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with due as (
    select s.user_id, s.activity_emailed_at, s.email_activity, s.email_mentions
    from public.account_settings s
    join auth.users u on u.id = s.user_id
    where (s.email_activity or s.email_mentions) and u.email is not null
      and coalesce(s.activity_emailed_at, '-infinity') < now() - interval '1 day'
      and not public.is_suspended(s.user_id)
      and exists (
        select 1 from public.notifications n
        where n.recipient_id = s.user_id and n.read_at is null
          and ((s.email_activity and n.kind in ('comment', 'reply'))
            or (s.email_mentions and n.kind = 'mention'))
          and n.visible_at <= now() - interval '15 minutes'
          and n.created_at > coalesce(s.activity_emailed_at, now() - interval '7 days')
      )
    order by s.activity_emailed_at nulls first
    limit least(greatest(p_limit, 1), 200)
    for update of s skip locked
  ),
  claimed as (
    update public.account_settings s set activity_emailed_at = now()
    from due where s.user_id = due.user_id
    returning s.user_id, s.locale, due.activity_emailed_at as since, due.email_activity,
      due.email_mentions
  )
  select c.user_id, u.email::text, coalesce(c.locale, 'en'),
    (select jsonb_agg(jsonb_build_object(
        'kind', n.kind,
        'actor', coalesce(nullif(a.display_name, ''), '@' || a.handle),
        'title', p.title,
        'url', '/@' || pa.handle || '/' || p.slug || case when n.comment_id is not null then '#c_' || n.comment_id else '' end
      ) order by n.created_at desc)
     from public.notifications n
     join public.profiles a on a.id = n.actor_id
     join public.posts p on p.id = n.post_id
     join public.profiles pa on pa.id = p.author_id
     where n.recipient_id = c.user_id and n.read_at is null
       and ((c.email_activity and n.kind in ('comment', 'reply'))
         or (c.email_mentions and n.kind = 'mention'))
       and n.created_at > coalesce(c.since, now() - interval '7 days')
       and public.can_view_post(p, c.user_id))
  from claimed c
  join auth.users u on u.id = c.user_id;
$function$;

-- Announcing reacts to the audience changing too (see announce_post).
drop trigger posts_announce on public.posts;
create trigger posts_announce before update of status, scheduled_at, audience on public.posts
  for each row execute function public.announce_post();

-- Gone with the link-only state.
drop function public.post_is_open(public.posts);
drop function public.request_post_link();
