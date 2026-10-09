-- Recommendations in Following: one entry per post, whoever recommends it; readers can opt out.
begin;
\ir ../helpers.psql
select no_plan();

select tests.user('rc-me') as me \gset
select tests.user('rc-kyle') as kyle \gset
select tests.user('rc-anna') as anna \gset
select tests.user('rc-author') as author \gset
select tests.user('rc-other') as other \gset
insert into public.follows (follower_id, followee_id) values (:'me', :'kyle'), (:'me', :'anna'), (:'me', :'author');
select tests.post(:'author', 'rc-followed') as followed_post \gset
select tests.post(:'other', 'rc-elsewhere') as elsewhere \gset
insert into public.reposts (user_id, post_id, comment) values
  (:'kyle', :'followed_post', ''), (:'anna', :'followed_post', 'Read this one'),
  (:'kyle', :'elsewhere', ''), (:'anna', :'elsewhere', '');

select tests.as_user(:'me');
select is((select count(*)::int from public.following_feed() where post_id = :'followed_post'), 1,
  'a post by someone I follow, recommended twice, shows once');
select results_eq(
  format($$select recommender_count, note from public.following_feed() where post_id = %L$$, :'followed_post'),
  $$values (2, 'Read this one')$$, 'with both recommenders counted and the note');
select is((select recommender_count from public.following_feed() where post_id = :'elsewhere'), 2,
  'a post by someone I don''t follow comes once, through the people who recommended it');
reset role;

update public.account_settings set show_recommendations = false where user_id = :'me';
select tests.as_user(:'me');
select is((select count(*)::int from public.following_feed() where post_id = :'elsewhere'), 0,
  'recommendations off: only what the people I follow wrote');
select is((select recommender_count from public.following_feed() where post_id = :'followed_post'), 0,
  'which still includes that post, without the label');
reset role;

select * from finish();
rollback;
