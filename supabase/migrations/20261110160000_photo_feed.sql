-- Photos among friends, before the public release (docs/decisions.md, 2026-11-10).

-- Cards react: post_media also says whether a post takes reactions and comments, and brings its
-- reactions by emoji with the asker's own marked, so the feed can show the same bar as the post
-- page. Counted here, where the post's visibility was checked once, rather than through the
-- reactions table's row-level security (a check per reaction).
drop function public.post_media(uuid[]);
create function public.post_media(p_ids uuid[])
returns table (
  id uuid, format text, audience text, photo_count int, cover jsonb, content jsonb,
  comments_enabled boolean, reactions_enabled boolean, reactions jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.format, p.audience,
    coalesce(jsonb_array_length(jsonb_path_query_first(p.content,
      'strict $.content[*] ? (@.type == "gallery").attrs.photos')), 0)::int,
    jsonb_path_query_first(p.content, 'strict $.content[*] ? (@.type == "gallery").attrs.photos[0]'),
    case
      when p.format = 'photo' then p.content
      when p.word_count <= 150
        and not jsonb_path_exists(p.content,
          'strict $.content[*] ? (@.type == "heading" || @.type == "image" || @.type == "embed" || @.type == "tableOfContents")')
        then p.content
    end,
    p.comments_enabled, p.reactions_enabled,
    case when p.reactions_enabled then coalesce((
      select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine)
        order by r.n desc, r.emoji)
      from (
        select emoji, count(*)::int as n, coalesce(bool_or(user_id = (select auth.uid())), false) as mine
        from public.reactions
        where post_id = p.id
        group by emoji
      ) r
    ), '[]'::jsonb) end
  from public.posts p
  where p.id = any(p_ids[1:100]) and public.can_view_post(p, (select auth.uid()));
$$;
revoke execute on function public.post_media(uuid[]) from public;
grant execute on function public.post_media(uuid[]) to anon, authenticated, service_role;

-- A Friends post's photos go straight to the private bucket from the writer's device, instead of
-- sitting in the public one (and on its CDN) until the post goes out. Into their own folder only,
-- as with public uploads; reading stays the app's alone (/media, and links it makes).
create policy "users upload their own private photos" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not public.is_suspended((select auth.uid()))
  );
