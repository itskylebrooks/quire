import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { BlogPage } from '@features/blog/blog-page';

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Recommendations');
  return { title: t('metaTitle'), robots: { index: false } };
}

/** The blog's Recommended tab: posts by others its writer recommended. */
export default async function RecommendedPage({ params }: Props) {
  const { handle } = await params;
  return <BlogPage handle={handle} recommended />;
}
