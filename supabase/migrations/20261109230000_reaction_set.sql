-- Reactions come from one chosen set: 👍 and ❤️ on every post, then feelings, then fun.
-- Nothing negative (no 👎, 😡 or ❌): a writer shouldn't get a notification that someone
-- disliked their essay, and a dislike counted in Trending as engagement. docs/decisions.md.
--
-- The list is the one in src/features/reactions/emoji-list.ts (a unit test keeps the two the
-- same). NOT VALID: reactions from before stay where they are and can still be taken back; only
-- new ones must come from the set.

alter table public.reactions add constraint reactions_offered check (
  emoji in (
    '👍', '❤️', '😂', '🔥', '😮', '💡', '🤔', '👏', '🎉',
    '😍', '🥹', '😔', '🫂', '🙏', '☕', '📚', '🍿', '👀',
    '😎', '🚀', '✨', '🌊', '🌱', '🎵', '🤘', '⚡', '🦄'
  )
) not valid;
