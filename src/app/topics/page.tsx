import { redirect } from 'next/navigation';

import { feature, requireFeature } from '@shared/lib/features-server';

/** Topics are part of Explore now; old links land there. */
export default async function TopicsPage() {
  await requireFeature('topics');
  if (!(await feature('explore'))) redirect('/');
  redirect('/explore#topics');
}
