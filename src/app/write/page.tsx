import { startDraft } from '@features/editor/start-draft';

/** "New post": an essay. Its type is set now and never changes. */
export default async function NewPostPage() {
  await startDraft('text', '/write');
}
