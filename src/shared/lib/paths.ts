// Public URLs. Next.js treats folders starting with "@" as parallel-route slots, so these
// pretty paths are rewritten to /u/... routes in next.config.mjs.

export const blogPath = (handle: string) => `/@${handle}`;
export const sectionPath = (handle: string, section: string) => `/@${handle}/s/${section}`;
export const postPath = (handle: string, slug: string) => `/@${handle}/${slug}`;
export const ownerListPath = (handle: string, list: string) => `/@${handle}/my/${list}`;
export const editorPath = (postId: string) => `/write/${postId}`;
