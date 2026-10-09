import { startDraft } from '@features/editor/start-draft';

/** "New photo post": photos first, a few words under them. Its type is set now and never changes. */
export default async function NewPhotoPostPage() {
  await startDraft('photo', '/write/photos');
}
