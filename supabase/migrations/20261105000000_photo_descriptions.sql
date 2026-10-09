-- A photo post goes out with about a sentence on its photos, not one character: at least 30
-- characters of text, spaces not counted (the editor shows how many are left, and counts the same
-- way: MIN_DESCRIPTION_CHARS). Checked when a post goes out or its text changes, so posts already
-- out aren't touched by a moderator hiding them or a writer pinning them.
create function public.posts_say_enough() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.format = 'photo' and new.status in ('published', 'scheduled')
     and (tg_op = 'INSERT' or old.status = 'draft' or new.content is distinct from old.content)
     and (
       select coalesce(sum(char_length(regexp_replace(t #>> '{}',
         '[[:space:]\u00a0\u2007\u202f\u200b\ufeff]', '', 'g'))), 0)
       from jsonb_path_query(new.content, 'strict $.**.text') as t
     ) < 30 then
    raise exception 'a photo post needs a sentence or so about its photos'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger posts_say_enough before insert or update of status, content on public.posts
  for each row execute function public.posts_say_enough();
