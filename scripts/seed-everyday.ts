import type { JSONContent } from '@tiptap/core';

import type { SeedPost, SeedProfile } from './seed-content';

// Everyday posts: short thoughts, lists, and photo posts, the way most people actually write.
// Mixed in with the longer pieces in seed-content.ts so feeds look like real ones.

const p = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const bullets = (items: string[]): JSONContent => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

export const everydayProfiles: SeedProfile[] = [
  {
    handle: 'anya',
    displayName: 'Anya Petrova',
    bio: 'Coffee, my dog Biscuit, and the light at 7 a.m.',
  },
  { handle: 'sam-k', displayName: 'Sam Kim', bio: 'Short notes from a long commute.' },
  { handle: 'noor', displayName: 'Noor Haddad', bio: 'Cooking for one, badly, then better.' },
];

export const everydayFollows: Array<[follower: string, followee: string]> = [
  ['mira', 'anya'],
  ['mira', 'sam-k'],
  ['mira', 'lena-reads'],
  ['anya', 'mira'],
  ['anya', 'noor'],
  ['sam-k', 'mira'],
  ['sam-k', 'tomas'],
  ['noor', 'lena-reads'],
  ['noor', 'anya'],
  ['lena-reads', 'noor'],
  ['tomas', 'sam-k'],
];

export const everydayPosts: SeedPost[] = [
  // Mira
  {
    author: 'mira',
    slug: 'flea-market-sunday',
    title: 'Sunday at the flea market',
    daysAgo: 0.2,
    views: 96,
    topics: ['life', 'history'],
    photos: [
      { name: 'flea-market', alt: 'A market stall under a red and white awning' },
      { name: 'fruit-stall', alt: 'Crates of plums, oranges and apples' },
      { name: 'old-map', alt: 'A folded city map, yellowed, with the river in blue' },
    ],
    description:
      'Went for light bulbs, came back with a map of the city from 1934 and a bag of plums. The map seller wanted twelve; we settled on eight.',
    comments: [
      {
        author: 'anya',
        body: 'Eight for a 1934 map is a steal.',
        replies: [
          {
            author: 'mira',
            body: 'I’ll frame it once I find a frame that costs less than the map.',
          },
        ],
      },
    ],
    reactions: [
      { author: 'anya', emoji: '❤️' },
      { author: 'sam-k', emoji: '👍' },
      { author: 'tomas', emoji: '🔥' },
    ],
  },
  {
    author: 'mira',
    slug: 'rain-again',
    title: 'Rain, again',
    daysAgo: 0.6,
    views: 41,
    topics: ['life'],
    content: doc(
      p(
        'Walked home in the rain without an umbrella. Forty minutes, soaked through, and somehow the best part of the day.',
      ),
    ),
    reactions: [
      { author: 'sam-k', emoji: '👍' },
      { author: 'noor', emoji: '❤️' },
    ],
  },
  {
    author: 'mira',
    slug: 'rooftops-after-the-storm',
    title: 'Rooftops after the storm',
    daysAgo: 2.3,
    views: 130,
    topics: ['photography'],
    photos: [
      { name: 'rooftops-dusk', alt: 'Rooftops and lit windows against a purple sky' },
      { name: 'night-street', alt: 'Tall buildings at dusk, a few windows lit' },
    ],
    description: 'Ten minutes after the rain stopped, every window came on at once.',
    reactions: [
      { author: 'anya', emoji: '😍' },
      { author: 'lena-reads', emoji: '❤️' },
    ],
  },
  {
    author: 'mira',
    slug: 'found-in-a-library-book',
    title: 'Found in a library book',
    daysAgo: 3.5,
    views: 77,
    topics: ['history', 'books'],
    content: doc(
      p(
        'Someone left a hand-drawn map of the old tram lines inside a library copy of a Simenon novel. Pencil, very careful, every stop named.',
      ),
      p(
        'I photographed it and put the book back exactly where it was. Someone else should find it too.',
      ),
    ),
    comments: [{ author: 'lena-reads', body: 'This is the best kind of marginalia.' }],
    reactions: [{ author: 'lena-reads', emoji: '📚' }],
  },
  {
    author: 'mira',
    slug: 'this-weekend',
    title: 'This weekend',
    daysAgo: 5,
    views: 35,
    topics: ['life'],
    content: doc(
      p('Small plans:'),
      bullets([
        'Walk the canal from the station to the end',
        'Return the library books (finally)',
        'Call Grandma about the old photo albums',
        'Do nothing for an hour, on purpose',
      ]),
    ),
  },
  {
    author: 'mira',
    slug: 'map-app-closed',
    title: 'Why I leave the map app closed on weekends',
    daysAgo: 6.2,
    views: 188,
    topics: ['travel', 'life'],
    content: doc(
      p(
        'On weekdays I let my phone get me from A to B. It’s good at that. On weekends I keep it in my pocket and walk until I don’t know where I am.',
      ),
      p(
        'You notice different things when you’re slightly lost. Street names start to matter. You look up. You ask someone, and they tell you about the bakery that closed in 1998.',
      ),
      p(
        'The worst that happens is a long way home. The best is the river stairs, or the courtyard with the lemon tree, or a café I’d never have found by searching for one.',
      ),
    ),
    comments: [
      {
        author: 'tomas',
        body: 'I tried this last Saturday and ended up in the same supermarket twice. Will try again.',
      },
    ],
    reactions: [
      { author: 'tomas', emoji: '👍' },
      { author: 'anya', emoji: '❤️' },
      { author: 'sam-k', emoji: '🌱' },
    ],
  },
  {
    author: 'mira',
    slug: 'morning-walk-640',
    title: 'Morning walk, 6:40',
    daysAgo: 8,
    views: 154,
    topics: ['nature', 'photography'],
    photos: [
      { name: 'misty-morning', alt: 'Grey hills fading into fog' },
      { name: 'park-path', alt: 'A sandy path through a park, trees ahead' },
      { name: 'park-bench', alt: 'The same path from further along, sun coming through' },
    ],
    description:
      'Nobody out except a man with two greyhounds, and me. The fog lifted right as I turned for home, which felt planned.',
    reactions: [
      { author: 'anya', emoji: '❤️' },
      { author: 'noor', emoji: '🌱' },
    ],
  },
  {
    author: 'mira',
    slug: 'overheard-on-the-tram',
    title: 'Overheard on the tram',
    daysAgo: 10,
    views: 62,
    topics: ['life'],
    content: doc(
      p('“I’m not lost, I’m just early for somewhere else.”'),
      p('A man of about eighty, to his wife. She did not look convinced.'),
    ),
    reactions: [
      { author: 'sam-k', emoji: '😂' },
      { author: 'tomas', emoji: '😂' },
    ],
  },
  {
    author: 'mira',
    slug: 'down-at-the-harbour',
    title: 'Down at the harbour',
    daysAgo: 13,
    views: 210,
    topics: ['travel', 'photography'],
    photos: [
      { name: 'harbour-boats', alt: 'Small sailing boats on calm water, the sun low' },
      { name: 'harbour-evening', alt: 'Two boats heading in, the sky going orange' },
    ],
    description: 'Stayed on the pier until the last boat came in.',
  },

  // Tomás
  {
    author: 'tomas',
    slug: 'shipped-a-tiny-thing',
    title: 'Shipped a tiny thing',
    daysAgo: 0.9,
    views: 58,
    topics: ['tech'],
    content: doc(
      p(
        'Added keyboard shortcuts to my notes app. Took twenty minutes. I’d been putting it off for four months.',
      ),
      p('The lesson, as always: the thing you’re avoiding is smaller than it looks.'),
    ),
    reactions: [
      { author: 'mira', emoji: '👍' },
      { author: 'sam-k', emoji: '🔥' },
    ],
  },
  {
    author: 'tomas',
    slug: 'my-desk-honestly',
    title: 'My desk, honestly',
    daysAgo: 4,
    views: 120,
    topics: ['life', 'tech'],
    photos: [
      { name: 'my-desk', alt: 'A laptop, a mug of coffee and a potted plant on a wooden desk' },
    ],
    description:
      'People post their setups and they’re always so clean. This is mine on a Tuesday. The plant is fake; it’s the only reason it’s alive.',
    comments: [
      {
        author: 'noor',
        body: 'The fake plant confession is the most relatable thing I’ve read this week.',
      },
    ],
    reactions: [{ author: 'noor', emoji: '😂' }],
  },
  {
    author: 'tomas',
    slug: 'todays-bug',
    title: 'Today’s bug',
    daysAgo: 7,
    views: 91,
    topics: ['tech'],
    content: doc(
      p(
        'Spent the morning on a bug that only happened on Thursdays. It was a time zone. It is always a time zone.',
      ),
    ),
    reactions: [{ author: 'mira', emoji: '😂' }],
  },

  // Lena
  {
    author: 'lena-reads',
    slug: 'abandoned-at-page-80',
    title: 'Abandoned at page 80',
    daysAgo: 1.5,
    views: 74,
    topics: ['books'],
    content: doc(
      p(
        'I’m giving myself permission to stop books I’m not enjoying. Today’s: a much-praised novel about a lighthouse keeper’s brother. Eighty pages, and nothing has happened, beautifully.',
      ),
      p('Back to the library it goes. No review this week; just this.'),
    ),
    comments: [
      {
        author: 'mira',
        body: 'Was it the one you mentioned a while ago? I’ll skip it.',
        replies: [{ author: 'lena-reads', body: 'The very same. Skip with confidence.' }],
      },
    ],
  },
  {
    author: 'lena-reads',
    slug: 'this-weeks-stack',
    title: 'This week’s stack',
    daysAgo: 3,
    views: 66,
    topics: ['books'],
    photos: [
      { name: 'book-stack', alt: 'Two shelves of books with colorful spines' },
      { name: 'library-shelf', alt: 'A tall library shelf, mostly dark and red spines' },
    ],
    description:
      'Two novels, one book about bridges, and a cookbook I will read like a novel and never cook from.',
    reactions: [{ author: 'noor', emoji: '📚' }],
  },

  // Anya
  {
    author: 'anya',
    slug: 'biscuit-big-park',
    title: 'Biscuit discovers the big park',
    daysAgo: 0.4,
    views: 143,
    topics: ['life', 'nature'],
    photos: [
      { name: 'biscuit-park', alt: 'A small ginger dog on a sandy park path' },
      { name: 'biscuit-grass', alt: 'The same dog, a little closer, trees behind' },
      { name: 'park-path', alt: 'The empty path ahead' },
    ],
    description:
      'First time off the leash in the big park. He ran in a perfect circle around me for ten minutes, then lay down in the only puddle.',
    comments: [
      { author: 'mira', body: 'The puddle is the whole story.' },
      { author: 'sam-k', body: 'Ten minutes of circles is elite behavior.' },
    ],
    reactions: [
      { author: 'mira', emoji: '😍' },
      { author: 'sam-k', emoji: '🥹' },
      { author: 'noor', emoji: '❤️' },
      { author: 'lena-reads', emoji: '❤️' },
    ],
  },
  {
    author: 'anya',
    slug: 'seven-oh-two',
    title: '7:02 a.m.',
    daysAgo: 1.8,
    views: 52,
    topics: ['food', 'life'],
    photos: [
      {
        name: 'flat-white',
        alt: 'A flat white in a white cup on a wooden table, a croissant beside it',
      },
    ],
    description: 'The good cup, the good light, four minutes before anyone needs anything from me.',
    reactions: [{ author: 'noor', emoji: '☕' }],
  },
  {
    author: 'anya',
    slug: 'neighbor-piano',
    title: 'The neighbor is learning piano',
    daysAgo: 4.5,
    views: 47,
    topics: ['music', 'life'],
    content: doc(
      p(
        'Three weeks in, she’s on the same eight bars of Satie. I’ve started looking forward to it. Tonight she got past the hard part and I nearly clapped through the wall.',
      ),
    ),
    reactions: [
      { author: 'mira', emoji: '❤️' },
      { author: 'lena-reads', emoji: '🎵' },
    ],
  },
  {
    author: 'anya',
    slug: 'worth-getting-up-for',
    title: 'Worth getting up for',
    daysAgo: 9,
    views: 88,
    topics: ['photography', 'nature'],
    photos: [
      { name: 'sunrise-hills', alt: 'The sun rising over purple hills' },
      { name: 'evening-hills', alt: 'Blue hills under a pale moon' },
    ],
    description: 'Set an alarm for 5:40 for the first time in years. Would do it again.',
  },

  // Sam
  {
    author: 'sam-k',
    slug: 'delayed-again',
    title: 'Delayed, again',
    daysAgo: 0.3,
    views: 29,
    topics: ['life', 'books'],
    content: doc(
      p('Train delayed twenty minutes. Read a whole short story on the platform. Honestly, a win.'),
    ),
  },
  {
    author: 'sam-k',
    slug: 'commute-math',
    title: 'Commute math',
    daysAgo: 2,
    views: 102,
    topics: ['life'],
    content: doc(
      p(
        'Two hours a day, five days a week, forty-odd weeks a year. That’s about twenty whole days a year on trains.',
      ),
      p(
        'I’ve decided they’re my reading days. Twenty days of reading isn’t a commute, it’s a holiday with bad coffee.',
      ),
    ),
    comments: [{ author: 'anya', body: 'A holiday with bad coffee is my new favorite phrase.' }],
    reactions: [
      { author: 'anya', emoji: '👍' },
      { author: 'mira', emoji: '📚' },
    ],
  },
  {
    author: 'sam-k',
    slug: 'lost-umbrellas',
    title: 'Lost umbrella count: 4',
    daysAgo: 6,
    views: 38,
    topics: ['life'],
    content: doc(
      p(
        'Year to date. All on trains. Somewhere there’s a depot full of umbrellas with my name on them, emotionally.',
      ),
    ),
    reactions: [{ author: 'mira', emoji: '😂' }],
  },
  {
    author: 'sam-k',
    slug: 'seat-14c',
    title: 'View from seat 14C',
    daysAgo: 11,
    views: 70,
    topics: ['photography', 'travel'],
    photos: [
      { name: 'rain-window', alt: 'Rain on a train window, city lights blurred behind it' },
      { name: 'rain-lights', alt: 'Blurred colored lights through raindrops' },
    ],
    description: 'The 18:52, somewhere between two stations I’ve never got off at.',
  },

  // Noor
  {
    author: 'noor',
    slug: 'lentil-soup-three',
    title: 'Lentil soup, attempt three',
    daysAgo: 1.2,
    views: 84,
    topics: ['food'],
    photos: [
      {
        name: 'lentil-soup',
        alt: 'A blue bowl of orange lentil soup with herbs, a spoon beside it',
      },
    ],
    description:
      'Attempt one was grey. Attempt two was salty. Attempt three: lemon at the end, more cumin than seems reasonable, and I’d serve it to guests. Well. To one guest.',
    comments: [{ author: 'anya', body: 'Lemon at the end is the trick for everything.' }],
    reactions: [
      { author: 'anya', emoji: '😍' },
      { author: 'lena-reads', emoji: '👍' },
    ],
  },
  {
    author: 'noor',
    slug: 'cooking-for-one',
    title: 'Cooking for one',
    daysAgo: 5.5,
    views: 61,
    topics: ['food', 'life'],
    content: doc(
      p(
        'Recipes are all for four. I’ve stopped dividing and started freezing. My freezer is now a library of labeled containers and future dinners.',
      ),
    ),
  },
  {
    author: 'noor',
    slug: 'saturday-market-haul',
    title: 'Saturday market haul',
    daysAgo: 7.5,
    views: 95,
    topics: ['food'],
    photos: [
      { name: 'fruit-stall', alt: 'Crates of fruit at a market stall' },
      { name: 'tomato-soup', alt: 'A bowl of tomato soup from above' },
    ],
    description: 'Bought too many tomatoes, so: soup. Recipe in the comments if anyone wants it.',
    comments: [
      {
        author: 'noor',
        body: 'Roast them with garlic first, then blend with a little stock and a lot of olive oil.',
        replies: [{ author: 'lena-reads', body: 'Saving this.' }],
      },
    ],
  },
];
