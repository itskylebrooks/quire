-- Drafts are no longer shared by link: a preview is its author's alone. A key that let anyone
-- read an unpublished post was a way to pass around content no one could see, report or review.
alter table public.posts drop column share_key;
