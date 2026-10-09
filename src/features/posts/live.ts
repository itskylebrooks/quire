/**
 * Whether readers can see the post. Live posts are edited through pending edits; drafts and
 * scheduled posts that have not gone out yet are edited in place.
 */
export function isLive(post: { status: string; scheduled_at: string | null }): boolean {
  if (post.status === 'published') return true;
  return (
    post.status === 'scheduled' &&
    !!post.scheduled_at &&
    Date.parse(post.scheduled_at) <= Date.now()
  );
}
