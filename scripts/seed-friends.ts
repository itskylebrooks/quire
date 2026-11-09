import type { JSONContent } from '@tiptap/core';

import type { SeedPost } from './seed-content';

// The friends' side of the sample data: who is friends with whom, the posts only they see (a
// Sunday, a night walk, a bad day), and a couple of conversations. Mixed into the same feeds as
// the public posts, so both sides of Quire show at once.

const p = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

/** Mutual, both ways; the seed also makes each pair follow each other, as accepting does. */
export const seedFriendships: Array<[a: string, b: string]> = [
  ['mira', 'anya'],
  ['mira', 'tomas'],
  ['mira', 'noor'],
  ['mira', 'lena-reads'],
  ['anya', 'noor'],
  ['anya', 'sam-k'],
  ['tomas', 'sam-k'],
];

// Only friends of the writer comment or react here: nobody else can see these posts.
export const friendsPosts: SeedPost[] = [
  {
    author: 'mira',
    slug: 'sunday-at-my-parents',
    title: 'Sunday at my parents’',
    daysAgo: 0.3,
    views: 6,
    audience: 'friends',
    photos: [
      { name: 'sunday-kitchen', alt: 'A pot of soup on the stove, steam rising' },
      { name: 'kitchen-table', alt: 'Two cups of coffee on a wooden table by the window' },
    ],
    description:
      'Soup, the good bread, and my father explaining the same chess opening for the fourth time. I didn’t mind. Nobody took a photo of the cake because it was gone too fast.',
    comments: [
      {
        author: 'anya',
        body: 'Your father’s chess lesson is a tradition at this point.',
        replies: [{ author: 'mira', body: 'Fifth time next Sunday. I’m counting.' }],
      },
    ],
    reactions: [
      { author: 'anya', emoji: '❤️' },
      { author: 'tomas', emoji: '😍' },
      { author: 'noor', emoji: '❤️' },
    ],
  },
  {
    author: 'mira',
    slug: 'night-walk-home',
    title: 'Night walk home',
    daysAgo: 1.2,
    views: 5,
    audience: 'friends',
    photos: [{ name: 'night-walk', alt: 'A wet street at night, lights smeared in the puddles' }],
    description:
      'Took the long way. The city is a different place after midnight: no one in a hurry, every window a small play.',
    reactions: [
      { author: 'lena-reads', emoji: '✨' },
      { author: 'anya', emoji: '❤️' },
    ],
  },
  {
    author: 'mira',
    slug: 'thinking-about-moving',
    title: 'Thinking about moving',
    daysAgo: 2.8,
    views: 7,
    audience: 'friends',
    content: doc(
      p(
        'Not far. Just enough that the view changes. I keep opening the listings at night and closing them in the morning.',
      ),
      p('Don’t tell my mother yet.'),
    ),
    comments: [
      { author: 'noor', body: 'The night listings are the honest ones.' },
      { author: 'tomas', body: 'If it has a balcony, I’ll help carry boxes.' },
    ],
    reactions: [{ author: 'anya', emoji: '🎉' }],
  },
  {
    author: 'anya',
    slug: 'biscuit-stole-the-sofa',
    title: 'Biscuit stole the sofa',
    daysAgo: 0.7,
    views: 4,
    audience: 'friends',
    photos: [{ name: 'biscuit-sofa', alt: 'A brown dog stretched across a whole sofa' }],
    description:
      'I got up for tea. Thirty seconds. Came back to this and sat on the floor like a guest.',
    comments: [{ author: 'mira', body: 'He has the face of someone who pays rent.' }],
    reactions: [
      { author: 'mira', emoji: '😂' },
      { author: 'noor', emoji: '🥹' },
      { author: 'sam-k', emoji: '😂' },
    ],
  },
  {
    author: 'anya',
    slug: 'bad-day-good-soup',
    title: 'Bad day, good soup',
    daysAgo: 3.2,
    views: 5,
    audience: 'friends',
    content: doc(
      p(
        'Everything went sideways by eleven. I left early, walked the dog twice, and made the lentil soup Noor taught me. It fixed about sixty percent of it.',
      ),
      p('The other forty is for tomorrow.'),
    ),
    reactions: [
      { author: 'noor', emoji: '❤️' },
      { author: 'mira', emoji: '🫂' },
    ],
  },
  {
    author: 'tomas',
    slug: 'late-night-still-stuck',
    title: 'Late, and still stuck',
    daysAgo: 1.6,
    views: 3,
    audience: 'friends',
    photos: [{ name: 'late-desk', alt: 'A desk lamp over a laptop and a cold cup of coffee' }],
    description:
      'Third evening on the same bug. The fix is probably one line and I will find it in the shower tomorrow.',
    comments: [{ author: 'mira', body: 'Go to bed. The shower knows.' }],
    reactions: [{ author: 'sam-k', emoji: '🫂' }],
  },
  {
    author: 'noor',
    slug: 'dinner-for-four',
    title: 'Dinner for four, for the first time',
    daysAgo: 2.1,
    views: 4,
    audience: 'friends',
    photos: [{ name: 'dinner-for-four', alt: 'A pot of tomato soup with bread beside it' }],
    description:
      'Cooked for other people for the first time since I moved. Nobody was polite about seconds, which is the review I wanted.',
    reactions: [
      { author: 'anya', emoji: '❤️' },
      { author: 'mira', emoji: '😍' },
    ],
  },
  {
    author: 'lena-reads',
    slug: 'birthday-books',
    title: 'Birthday books',
    daysAgo: 4.1,
    views: 3,
    audience: 'friends',
    photos: [{ name: 'birthday-books', alt: 'A stack of new books with their ribbons still on' }],
    description:
      'Six books, two of them the same one from two people who don’t know each other. I’m taking it as a sign to read it first.',
    reactions: [{ author: 'mira', emoji: '📚' }],
  },
];

export type SeedConversation = {
  between: [string, string];
  messages: Array<{ from: string; body: string; minutesAgo: number }>;
  /** Who hasn't opened it since the last message (for the unread dot); the other has. */
  unreadFor?: string;
};

export const seedConversations: SeedConversation[] = [
  {
    between: ['mira', 'anya'],
    messages: [
      { from: 'anya', body: 'Are you still coming Saturday?', minutesAgo: 1500 },
      { from: 'mira', body: 'Yes! Bringing the plums from the market.', minutesAgo: 1480 },
      {
        from: 'anya',
        body: 'Biscuit will be thrilled. He loves plums. He is not allowed plums.',
        minutesAgo: 1470,
      },
      { from: 'mira', body: 'Noted. Plums at eye level only.', minutesAgo: 1465 },
      { from: 'anya', body: 'Saw your night walk photo. Which street is that?', minutesAgo: 40 },
      { from: 'anya', body: 'I want to go when it rains next.', minutesAgo: 39 },
    ],
    unreadFor: 'mira',
  },
  {
    between: ['mira', 'tomas'],
    messages: [
      { from: 'mira', body: 'Did the shower find the bug?', minutesAgo: 600 },
      { from: 'tomas', body: 'It did. One line. I hate it here.', minutesAgo: 540 },
      { from: 'mira', body: 'Told you. Balcony offer still stands?', minutesAgo: 530 },
      { from: 'tomas', body: 'Boxes, yes. Pianos, no.', minutesAgo: 525 },
    ],
  },
];
