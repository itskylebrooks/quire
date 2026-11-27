import type { Profile } from '@features/profiles/types';

export type BlogSettings = {
  /** Where else to find the writer: up to five web addresses, shown under the bio. */
  links: string[];
  showSections: boolean;
  notifyNewPosts: boolean;
  /** Search engines may list the blog (AI crawlers never may). */
  searchable: boolean;
  /** Others may see who follows the writer and whom they follow (the numbers always show). */
  showFollows: boolean;
};

export type ProfileStats = {
  followers: number;
  following: number;
  posts: number;
};

export type Section = {
  id: string;
  slug: string;
  title: string;
  /** Who sees it: everyone, or the writer's friends (its posts may still be public). */
  audience: 'public' | 'friends';
};

export type Blog = {
  profile: Profile;
  settings: BlogSettings;
  stats: ProfileStats;
  sections: Section[];
};
