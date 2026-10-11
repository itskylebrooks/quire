import { redirect } from 'next/navigation';

import { MAX_QUERY_LENGTH, explorePath } from '@features/search/query';
import { requireFeature } from '@shared/lib/features-server';

type Props = { searchParams: Promise<{ q?: string | string[]; tab?: string | string[] }> };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Search moved to Explore; old links (and browsers' search shortcuts) still land there. */
export default async function SearchPage({ searchParams }: Props) {
  await requireFeature('explore');
  const params = await searchParams;
  const q = (first(params.q) ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  redirect(explorePath(q, first(params.tab) === 'blogs' ? 'blogs' : 'posts'));
}
