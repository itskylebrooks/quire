import type { JSONContent } from '@tiptap/core';

// Sample blogs for local development. `pnpm seed` loads them into Supabase.

const p = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h = (level: 2 | 3, text: string): JSONContent => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const list = (type: 'bulletList' | 'orderedList', items: string[]): JSONContent => ({
  type,
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});

export type SeedProfile = { handle: string; displayName: string; bio: string; links?: string[] };

export const seedProfiles: SeedProfile[] = [
  {
    handle: 'mira',
    displayName: 'Mira Sokol',
    bio: 'City walks, old maps and the stories streets keep.',
    links: ['https://example.com/photos', 'https://www.instagram.com/mira.walks/'],
  },
  { handle: 'tomas', displayName: 'Tomás Reyes', bio: 'Notes on building small software, slowly.' },
  { handle: 'lena-reads', displayName: 'Lena Hart', bio: 'One book a week, reviewed honestly.' },
];

export const seedSections: Record<string, Array<{ slug: string; title: string }>> = {
  mira: [
    { slug: 'walks', title: 'Walks' },
    { slug: 'maps', title: 'Maps' },
  ],
  tomas: [{ slug: 'devlog', title: 'Devlog' }],
};

export const seedFollows: Array<[follower: string, followee: string]> = [
  ['tomas', 'mira'],
  ['lena-reads', 'mira'],
  ['mira', 'tomas'],
];

export type SeedPost = {
  author: string;
  slug: string;
  title: string;
  daysAgo: number;
  views: number;
  /** Public unless said otherwise; a Friends post reaches only the writer's friends. */
  audience?: 'public' | 'friends';
  pinned?: boolean;
  pinColor?: string;
  sections?: string[];
  /** Topic slugs (up to three). */
  topics?: string[];
  /** A text post's body. */
  content?: JSONContent;
  /** A photo post: its photos (see scripts/seed-photos.ts) and one description. */
  photos?: Array<{ name: string; alt: string }>;
  description?: string;
  comments?: Array<{
    author: string;
    body: string;
    replies?: Array<{ author: string; body: string }>;
  }>;
  reactions?: Array<{ author: string; emoji: string }>;
};

export const seedPosts: SeedPost[] = [
  {
    author: 'mira',
    slug: 'river-stairs',
    topics: ['history', 'travel'],
    title: 'The forgotten river stairs',
    daysAgo: 1,
    views: 412,
    pinned: true,
    pinColor: '#6e2a33',
    sections: ['walks'],
    content: {
      type: 'doc',
      content: [
        p(
          'Halfway along the embankment there is a flight of stone stairs that leads straight into the water. Nobody uses them now, and most people walk past without noticing.',
        ),
        h(2, 'Why stairs into a river?'),
        p(
          'Before the bridges, ferrymen tied up here. The stairs were the bus stop of their day: you waited on the bottom step and waved.',
        ),
        {
          type: 'callout',
          attrs: { color: 'purple' },
          content: [p('Go at low tide. The lowest six steps only appear for an hour or two.')],
        },
        h(3, 'How to find them'),
        list('orderedList', [
          'Start at the old customs house.',
          'Walk east until the railings change from iron to stone.',
          'Look for the gap with the worn brass ring.',
        ]),
        {
          type: 'blockquote',
          content: [p('Every city has a back door. Usually it faces the water.')],
        },
        { type: 'horizontalRule' },
        p('Next week: the tunnel under the market, and who still holds the key.'),
      ],
    },
    comments: [
      {
        author: 'tomas',
        body: 'Went there on Sunday. The brass ring is still there!',
        replies: [{ author: 'mira', body: 'Told you. Did you catch low tide?' }],
      },
      { author: 'lena-reads', body: 'This would make a great short story setting.' },
    ],
    reactions: [
      { author: 'tomas', emoji: '👍' },
      { author: 'lena-reads', emoji: '👍' },
      { author: 'lena-reads', emoji: '🌊' },
    ],
  },
  {
    author: 'tomas',
    slug: 'smaller-scope',
    topics: ['tech'],
    title: 'Shipping by cutting scope, again',
    daysAgo: 3,
    views: 230,
    sections: ['devlog'],
    content: {
      type: 'doc',
      content: [
        p(
          'Every project I finish has the same shape: a long list of ideas, and a much shorter list of things that shipped.',
        ),
        list('bulletList', [
          'Write the smallest version that is useful to one person.',
          'Delete features before polishing them.',
          'Keep a "later" file so ideas are parked, not lost.',
        ]),
        {
          type: 'codeBlock',
          attrs: { language: 'sh' },
          content: [{ type: 'text', text: 'git log --oneline | wc -l' }],
        },
        p('That number keeps going up. That is the only metric I trust.'),
      ],
    },
    reactions: [{ author: 'mira', emoji: '👍' }],
  },
  {
    author: 'mira',
    slug: 'old-maps',
    topics: ['history'],
    title: 'Reading a map from 1890',
    daysAgo: 6,
    views: 980,
    sections: ['maps'],
    content: {
      type: 'doc',
      content: [
        p(
          'Old maps lie in interesting ways. They show what the surveyor wanted you to see, and quietly leave out the rest.',
        ),
        h(2, 'Three things to look for'),
        list('bulletList', [
          'Blank areas: unmapped is not the same as empty.',
          'Street names that changed twice.',
          'Buildings drawn in outline only — planned, never built.',
        ]),
      ],
    },
  },
  {
    author: 'lena-reads',
    slug: 'quiet-novel',
    topics: ['books'],
    title: 'A quiet novel that stayed with me',
    daysAgo: 2,
    views: 120,
    content: {
      type: 'doc',
      content: [
        p(
          'Nothing much happens in this book, and that is the point. A lighthouse keeper writes letters to a brother who never answers.',
        ),
        p('Four stars. Read it slowly, in the evening.'),
      ],
    },
  },
];
