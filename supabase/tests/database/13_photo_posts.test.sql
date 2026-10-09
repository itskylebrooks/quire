-- Photo posts: started as one (the type never changes), their photos a gallery block at the
-- start; one goes out only with a title, photos and words; cards learn about the photos without
-- reading the whole post.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('ph-ada') as ada \gset
select tests.user('ph-bea') as bea \gset

select tests.as_user(:'ada');
insert into public.posts (author_id, slug, title) values (auth.uid(), 'ph-essay', 'An essay')
  returning id as essay \gset
select is((select format from public.posts where id = :'essay'), 'text', 'a new post is an essay');
select throws_ok(format($$update public.posts set content = '{"type":"doc","content":[{"type":"gallery","attrs":{"photos":[]}}]}' where id = %L$$, :'essay'),
  '23514', null, 'photos don''t turn an essay into a photo post');
select throws_ok(format($$update public.posts set format = 'photo' where id = %L$$, :'essay'),
  '42501', null, 'nobody changes a post''s type');

insert into public.posts (author_id, slug, title, format) values (auth.uid(), 'ph-one', 'Harbour', 'photo')
  returning id as one \gset
select throws_ok(format($$update public.posts set status = 'published' where id = %L$$, :'one'),
  '23514', null, 'a photo post doesn''t go out without photos');
update public.posts set content = '{"type":"doc","content":[
    {"type":"gallery","attrs":{"photos":[
      {"src":"/media/x/a.jpg","alt":"Boats","width":2048,"height":1365,"variants":[640,1280]},
      {"src":"/media/x/b.jpg","alt":"","width":1200,"height":1600,"variants":[640]}]}}
  ]}'::jsonb
  where id = :'one';
select throws_ok(format($$update public.posts set content = jsonb_set(content, '{content}', content->'content' || '[{"type":"image","attrs":{"src":"/media/x/c.jpg"}}]') where id = %L$$, :'one'),
  '23514', null, 'a photo post''s pictures are its photos, not images in the text');
select throws_ok(format($$update public.posts set status = 'published' where id = %L$$, :'one'),
  '23514', null, 'not without some words about them');

update public.posts set content = jsonb_set(content, '{content}', content->'content' ||
  '[{"type":"paragraph","content":[{"type":"text","text":"Morning at the docks."}]}]'::jsonb), title = ''
  where id = :'one';
select throws_ok(format($$update public.posts set status = 'published' where id = %L$$, :'one'),
  '23514', null, 'nor without a title');
update public.posts set title = 'Harbour' where id = :'one';
select throws_ok(format($$update public.posts set status = 'published' where id = %L$$, :'one'),
  '23514', null, 'nor with a few words: it takes about a sentence (30 characters, spaces aside)');
update public.posts set content = jsonb_set(content, '{content,1,content,0,text}',
  '"Morning at the docks, before the gulls."') where id = :'one';
select lives_ok(format($$update public.posts set status = 'published' where id = %L$$, :'one'),
  'with a title, photos and a sentence it goes out');
select throws_ok(format($$update public.posts set format = 'text' where id = %L$$, :'one'),
  '42501', null, 'nobody sets the format by hand');
select throws_ok(format($$update public.posts set content = jsonb_set(content, '{content,1,content,0,text}', '"Docks."') where id = %L$$, :'one'),
  '23514', null, 'a live photo post''s text can''t shrink below a sentence either');
reset role;
-- A post that went out before the rule keeps working: pinning or renaming it doesn't touch its text.
alter table public.posts disable trigger posts_say_enough;
update public.posts set content = jsonb_set(content, '{content,1,content,0,text}', '"Docks."')
  where id = :'one';
alter table public.posts enable trigger posts_say_enough;
select lives_ok(format($$update public.posts set pinned = true, title = 'Harbour, again' where id = %L$$, :'one'),
  'pinning or renaming an older photo post with a short description works');
reset role;
select tests.as_nobody();

-- Cards: format, count and the first photo, for anyone who can read the post.
select tests.as_anon();
select results_eq(
  format($$select format, photo_count, cover->>'src', (cover->>'width')::int from public.post_media(array[%L]::uuid[])$$, :'one'),
  $$values ('photo', 2, '/media/x/a.jpg', 2048)$$,
  'a reader''s card gets the format, two photos and the first one');
reset role;
select tests.as_nobody();

-- Short text posts come whole for their card; articles don't.
select tests.post(:'ada', 'ph-short') as short_post \gset
insert into public.posts (author_id, slug, title, content) values (:'ada', 'ph-article', 'Long', '{"type":"doc","content":[
  {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Part one"}]},
  {"type":"paragraph","content":[{"type":"text","text":"Words."}]}]}') returning id as article \gset
update public.posts set status = 'published' where id = :'article';
select tests.as_anon();
select isnt((select content from public.post_media(array[:'short_post'::uuid])), null, 'a short post comes whole');
select is((select content from public.post_media(array[:'article'::uuid])), null, 'an article with headings doesn''t');
reset role;
select tests.as_nobody();

-- A draft's photos stay private.
select tests.as_user(:'ada');
insert into public.posts (author_id, slug, title) values (auth.uid(), 'ph-draft', 'Secret')
  returning id as draft \gset
reset role;
select tests.as_user(:'bea');
select is_empty(format($$select * from public.post_media(array[%L]::uuid[])$$, :'draft'),
  'someone else learns nothing about a draft');
reset role;
select tests.as_nobody();

select * from finish();
rollback;
