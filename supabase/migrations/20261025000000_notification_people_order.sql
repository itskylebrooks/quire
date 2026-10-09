-- Grouped notifications name the newest people first. Reactions made in the same instant tied,
-- so the second name could be the newest person again ("Tomás and Tomás"). The latest
-- notification decides the order now, as it decides which one the entry shows.

create or replace function public.notification_groups(p_tab text, p_limit int)
returns table (
  latest_id bigint, actor_ids uuid[], actor_count int, emojis text[], unread boolean
)
language sql stable set search_path = '' as $$
  with mine as (
    select n.id, n.actor_id, n.emoji, n.created_at, n.read_at,
      case when n.kind in ('reaction', 'comment_like', 'repost', 'follow')
        then concat_ws(':', n.kind, n.post_id, n.comment_id,
          to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD'))
        else n.id::text
      end as group_key
    from public.notifications n
    where n.recipient_id = (select auth.uid())
      and case p_tab
        when 'comments' then n.kind in ('comment', 'reply', 'mention')
        when 'likes' then n.kind in ('reaction', 'comment_like')
        when 'follows' then n.kind = 'follow'
        else true
      end
    order by n.created_at desc
    limit 500
  ),
  people as (
    select group_key, actor_id, max(created_at) as at, max(id) as last_id
    from mine group by group_key, actor_id
  ),
  groups as (
    select group_key, max(id) as latest_id, max(created_at) as latest_at,
      bool_or(read_at is null) as unread,
      array_agg(distinct emoji) filter (where emoji is not null) as emojis
    from mine group by group_key
  )
  select g.latest_id,
    array(select p.actor_id from people p where p.group_key = g.group_key
          order by p.at desc, p.last_id desc limit 2),
    (select count(*)::int from people p where p.group_key = g.group_key),
    coalesce(g.emojis, '{}'),
    g.unread
  from groups g
  order by g.latest_at desc, g.latest_id desc
  limit least(greatest(p_limit, 1), 100);
$$;
