-- The client-facing surface, pinned. If one of these fails after a migration, the grants or
-- functions anyone can reach have changed: make sure that was intended, then update the list.
begin;
\ir ../helpers.psql
select no_plan();

-- Row-level security everywhere ---------------------------------------------------------

select is_empty(
  $$ select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity $$,
  'every table has row-level security'
);

-- Views run with the reader's rights, all of them. Counts that need more (topic follows, trending)
-- come from security-definer functions that return only the counts.
select is_empty(
  $$ select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and not coalesce(c.reloptions @> array['security_invoker=true'], false) $$,
  'every view runs with the reader''s rights'
);

-- Grants ---------------------------------------------------------------------------------

select set_eq(
  $$select format('%s:%s:%s', table_name, grantee, string_agg(privilege_type, ',' order by privilege_type)) from information_schema.table_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated') group by table_name, grantee order by 1$$,
  array[
    'account_settings:authenticated:SELECT',
    'blocks:anon:SELECT',
    'blocks:authenticated:DELETE,INSERT,SELECT',
    'comment_like_counts:anon:SELECT',
    'comment_like_counts:authenticated:SELECT',
    'comment_likes:anon:SELECT',
    'comment_likes:authenticated:DELETE,INSERT,SELECT',
    'comment_mentions:anon:SELECT',
    'comment_mentions:authenticated:SELECT',
    'comments:anon:SELECT',
    'comments:authenticated:SELECT',
    'conversation_reads:authenticated:SELECT',
    'conversations:authenticated:SELECT',
    'follows:anon:SELECT',
    'friend_requests:authenticated:DELETE,SELECT',
    'friends:authenticated:DELETE,SELECT',
    'follows:authenticated:DELETE,SELECT',
    'handle_history:anon:SELECT',
    'handle_history:authenticated:SELECT',
    'listed_posts:anon:SELECT',
    'listed_posts:authenticated:SELECT',
    'messages:authenticated:SELECT',
    'moderation_actions:authenticated:SELECT',
    'notifications:authenticated:DELETE,SELECT',
    'post_counts:anon:SELECT',
    'post_counts:authenticated:SELECT',
    'post_drafts:authenticated:DELETE,INSERT,SELECT',
    'post_sections:anon:SELECT',
    'post_sections:authenticated:DELETE,INSERT,SELECT',
    'post_topics:anon:SELECT',
    'post_topics:authenticated:SELECT',
    'post_view_events:authenticated:SELECT',
    'push_subscriptions:authenticated:DELETE,SELECT',
    'posts:anon:SELECT',
    'posts:authenticated:DELETE,SELECT',
    'profile_stats:anon:SELECT',
    'profile_stats:authenticated:SELECT',
    'reaction_counts:anon:SELECT',
    'reaction_counts:authenticated:SELECT',
    'reactions:anon:SELECT',
    'reactions:authenticated:DELETE,SELECT',
    'reports:authenticated:SELECT',
    'repost_counts:anon:SELECT',
    'repost_counts:authenticated:SELECT',
    'reposts:anon:SELECT',
    'reposts:authenticated:DELETE,SELECT',
    'saved_posts:authenticated:DELETE,INSERT,SELECT',
    'sections:anon:SELECT',
    'sections:authenticated:DELETE,INSERT,SELECT,UPDATE',
    'topic_follows:anon:SELECT',
    'topic_follows:authenticated:DELETE,SELECT',
    'topic_stats:anon:SELECT',
    'topic_stats:authenticated:SELECT',
    'topics:anon:SELECT',
    'topics:authenticated:SELECT',
    'trending_posts:anon:SELECT',
    'trending_posts:authenticated:SELECT',
    'visible_posts:anon:SELECT',
    'visible_posts:authenticated:SELECT'
  ],
  'table privileges for anon and authenticated are exactly these'
);

select set_eq(
  $$select format('%s:%s:%s:%s', c.table_name, c.grantee, c.privilege_type, string_agg(c.column_name, ',' order by c.column_name)) from information_schema.column_privileges c where c.table_schema = 'public' and c.grantee in ('anon', 'authenticated') and not exists (select 1 from information_schema.table_privileges t where t.table_schema = 'public' and t.table_name = c.table_name and t.grantee = c.grantee and t.privilege_type = c.privilege_type) group by c.table_name, c.grantee, c.privilege_type order by 1$$,
  array[
    'account_settings:authenticated:UPDATE:digest_following,digest_trending,email_activity,email_mentions,email_messages,email_new_posts,locale,mentions_from,show_recommendations',
    'comments:authenticated:INSERT:author_id,body,parent_id,post_id',
    'comments:authenticated:UPDATE:body',
    'follows:authenticated:INSERT:followee_id,follower_id',
    'notifications:authenticated:UPDATE:read_at',
    'post_drafts:authenticated:UPDATE:content,title',
    'posts:authenticated:INSERT:author_id,content,format,imported_from,slug,title',
    'posts:authenticated:UPDATE:audience,comments_enabled,content,excerpt,pin_color,pinned,preview_description,preview_image_url,reactions_enabled,scheduled_at,slug,social_description,social_image_url,social_title,status,title',
    'profiles:anon:SELECT:avatar_url,bio,created_at,display_name,handle,id,links,notify_new_posts,official,push_kinds,searchable,show_author,show_follows,show_sections,terms_version',
    'profiles:authenticated:SELECT:avatar_url,bio,created_at,display_name,handle,id,links,notify_new_posts,official,push_kinds,searchable,show_author,show_follows,show_sections,terms_version',
    'profiles:authenticated:UPDATE:age_confirmed_at,avatar_url,bio,display_name,handle,links,notify_new_posts,push_kinds,searchable,show_author,show_follows,show_sections,terms_version',
    'reactions:authenticated:INSERT:emoji,post_id,user_id',
    'reports:authenticated:INSERT:details,good_faith,reason,reporter_id,target_id,target_type',
    'reposts:authenticated:INSERT:comment,post_id,user_id',
    'suspensions:authenticated:SELECT:created_at,profile_id,reason,rule,until',
    'topic_follows:authenticated:INSERT:topic,user_id'
  ],
  'column privileges (where there is no table-wide grant) are exactly these'
);

-- Functions ----------------------------------------------------------------------------

select is_empty(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and not coalesce(p.proconfig::text like '%search_path=%', false) $$,
  'every security-definer function pins its search_path'
);

select set_eq(
  $$select format('%s:%s', p.proname, concat_ws('+', case when has_function_privilege('anon', p.oid, 'execute') then 'anon' end, case when has_function_privilege('authenticated', p.oid, 'execute') then 'authenticated' end)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) order by 1$$,
  array[
    'accept_friend_request:authenticated',
    'block_site:authenticated',
    'blocked_sites_list:authenticated',
    'blocked_with_me:anon+authenticated',
    'blocks_me:anon+authenticated',
    'blog_posts:anon+authenticated',
    'conversation_open_to_me:authenticated',
    'conversations_page:authenticated',
    'delete_comment:authenticated',
    'dismiss_reports:authenticated',
    'doc_text:anon+authenticated',
    'follow_counts:anon+authenticated',
    'follow_list:anon+authenticated',
    'follows_visible:anon+authenticated',
    'following_feed:authenticated',
    'get_post_by_slug:anon+authenticated',
    'handle_status:authenticated',
    'is_admin:anon+authenticated',
    'is_moderator:anon+authenticated',
    'is_placeholder_handle:anon+authenticated',
    'is_reserved_handle:anon+authenticated',
    'is_retired_handle:anon+authenticated',
    'is_service_role:anon+authenticated',
    'is_settled:anon+authenticated',
    'media_visible:anon+authenticated',
    'is_suspended:anon+authenticated',
    'invite_link_inviter:anon+authenticated',
    'join_by_invite:authenticated',
    'mark_conversation_read:authenticated',
    'mention_suggestions:authenticated',
    'my_invite_link:authenticated',
    'redeem_invite:authenticated',
    'set_invite_link:authenticated',
    'moderate_comment:authenticated',
    'moderate_message:authenticated',
    'moderate_post:authenticated',
    'moderation_queue:authenticated',
    'notification_groups:authenticated',
    'open_post_source:anon+authenticated',
    'post_accepts:anon+authenticated',
    'post_can_be_saved:authenticated',
    'fade_slowness:anon+authenticated',
    'post_engagement:anon+authenticated',
    'post_interest:anon+authenticated',
    'post_is_listed:anon+authenticated',
    'post_is_live:anon+authenticated',
    'post_media:anon+authenticated',
    'post_visible_to_me:anon+authenticated',
    'post_visible:anon+authenticated',
    'register_push_subscription:authenticated',
    'related_posts:anon+authenticated',
    'reply_accepts:authenticated',
    'require_moderator:authenticated',
    'saved_posts_page:authenticated',
    'search_posts:anon+authenticated',
    'send_friend_request:authenticated',
    'send_message:authenticated',
    'section_visible:anon+authenticated',
    'rank_post:authenticated',
    'ranking_age:anon+authenticated',
    'ranking_breakdown:authenticated',
    'safe_time_zone:authenticated',
    'set_post_sections:authenticated',
    'set_post_topics:authenticated',
    'slug_available:anon+authenticated',
    'suggested_blogs:anon+authenticated',
    'suspend_account:authenticated',
    'suspended_among:anon+authenticated',
    'topic_posts:anon+authenticated',
    'topic_counts:anon+authenticated',
    'topics_feed:authenticated',
    'trending_scores:anon+authenticated',
    'unread_conversations:authenticated',
    'unblock_site:authenticated',
    'unsuspend_account:authenticated',
    'valid_profile_links:authenticated',
    'writer_stats:authenticated'
  ],
  'functions callable by anon / authenticated are exactly these'
);

-- New objects start closed --------------------------------------------------------------

select is_empty(
  $$ select d.defaclobjtype::text from pg_default_acl d
     join pg_namespace n on n.oid = d.defaclnamespace
     join pg_roles r on r.oid = d.defaclrole
     cross join lateral aclexplode(d.defaclacl) a
     join pg_roles g on g.oid = a.grantee
     where n.nspname = 'public' and r.rolname = 'postgres' and g.rolname in ('anon', 'authenticated') $$,
  'tables, functions and sequences created later grant nothing to clients by default'
);

-- And in practice: a table and a function created now are out of every client's reach until a
-- migration grants something on purpose.
create table public.__new_table (x int);
create function public.__new_function() returns int language sql as 'select 1';
select ok(not has_table_privilege('anon', 'public.__new_table', 'select')
  and not has_table_privilege('authenticated', 'public.__new_table', 'select,insert,update,delete'),
  'a new table is closed to clients');
select ok(not has_function_privilege('anon', 'public.__new_function()', 'execute')
  and not has_function_privilege('authenticated', 'public.__new_function()', 'execute'),
  'a new function is closed to clients');

select * from finish();
rollback;
