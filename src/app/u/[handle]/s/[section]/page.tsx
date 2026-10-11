import type { Metadata } from 'next';

import { BlogPage, loadBlog } from '@features/blog/blog-page';
import { profileName } from '@features/profiles/types';
import { sectionPath } from '@shared/lib/paths';

type Props = {
  params: Promise<{ handle: string; section: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, section } = await params;
  const blog = await loadBlog(handle);
  const match = blog?.sections.find((s) => s.slug === section);
  if (!blog || !match) return {};
  return {
    title: `${match.title} · ${profileName(blog.profile)}`,
    robots: blog.settings.searchable ? undefined : { index: false, follow: false },
    alternates: { canonical: sectionPath(blog.profile.handle, match.slug) },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const [{ handle, section }, { q }] = await Promise.all([params, searchParams]);
  return <BlogPage handle={handle} sectionSlug={section} search={Array.isArray(q) ? q[0] : q} />;
}
