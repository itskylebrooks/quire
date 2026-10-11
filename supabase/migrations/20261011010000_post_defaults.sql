-- Comments and reactions are each post's own choice, on unless the writer turns them off when
-- publishing; the blog-wide switches are gone.

-- A blog that had them off: its posts keep that, each on its own.
update public.posts p set comments_enabled = false
from public.profiles b where b.id = p.author_id and not b.allow_comments;
update public.posts p set reactions_enabled = false
from public.profiles b where b.id = p.author_id and not b.allow_reactions;

create or replace function public.post_accepts(p_post_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p
    where p.id = p_post_id
      and public.can_view_post(p, (select auth.uid()))
      and p.status <> 'draft'
      and not public.is_blocked(p.author_id, (select auth.uid()))
      and case p_kind
        when 'comment' then p.comments_enabled
        when 'reaction' then p.reactions_enabled
        else false
      end
  );
$$;

alter table public.profiles drop column allow_comments;
alter table public.profiles drop column allow_reactions;
