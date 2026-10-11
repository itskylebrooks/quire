export type BlockId =
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'quote'
  | 'callout'
  | 'divider'
  | 'image'
  | 'code'
  | 'toc'
  | 'embed';

export type BlockItem = {
  id: BlockId;
  /** English name, for search; the menu shows Editor.blocks messages. */
  title: string;
  keywords: string[];
};

export const BLOCK_ITEMS: BlockItem[] = [
  {
    id: 'heading2',
    title: 'Heading',
    keywords: ['h2', 'title', 'заголовок'],
  },
  {
    id: 'heading3',
    title: 'Subheading',
    keywords: ['h3', 'подзаголовок'],
  },
  {
    id: 'bulletList',
    title: 'Bulleted list',
    keywords: ['ul', 'bullets', 'список'],
  },
  {
    id: 'orderedList',
    title: 'Numbered list',
    keywords: ['ol', 'numbers', 'список'],
  },
  {
    id: 'quote',
    title: 'Quote',
    keywords: ['blockquote', 'цитата'],
  },
  {
    id: 'callout',
    title: 'Callout',
    keywords: ['note', 'box', 'выноска'],
  },
  {
    id: 'divider',
    title: 'Divider',
    keywords: ['hr', 'line', 'separator', 'разделитель'],
  },
  {
    id: 'image',
    title: 'Image',
    keywords: ['picture', 'photo', 'картинка'],
  },
  { id: 'code', title: 'Code', keywords: ['pre', 'snippet', 'код'] },
  {
    id: 'embed',
    title: 'Embed',
    keywords: [
      'video',
      'youtube',
      'vimeo',
      'twitter',
      'x',
      'telegram',
      'spotify',
      'music',
      'podcast',
      'видео',
    ],
  },
  {
    id: 'toc',
    title: 'Table of contents',
    keywords: ['toc', 'contents', 'содержание'],
  },
];

export type BlockUsage = Partial<Record<BlockId, number>>;

const FAVORITES = 3;

/**
 * Items for the slash menu. With no query, the three most-used blocks lead, then the rest in
 * their usual order. With a query, matches on title (English or the writer's language) or
 * keyword, prefix matches first.
 */
export function rankBlockItems(
  query: string,
  usage: BlockUsage = {},
  titles: Partial<Record<BlockId, string>> = {},
): BlockItem[] {
  const q = query.trim().toLowerCase();

  if (!q) {
    const favorites = BLOCK_ITEMS.filter((item) => (usage[item.id] ?? 0) > 0)
      .sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0))
      .slice(0, FAVORITES);
    return [...favorites, ...BLOCK_ITEMS.filter((item) => !favorites.includes(item))];
  }

  const score = (item: BlockItem) => {
    const local = titles[item.id]?.toLowerCase();
    const words = [item.title.toLowerCase(), ...(local ? [local] : []), ...item.keywords];
    if (words.some((word) => word.startsWith(q))) return 2;
    if (words.some((word) => word.includes(q))) return 1;
    return 0;
  };
  return BLOCK_ITEMS.map((item) => ({ item, score: score(item) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

const USAGE_KEY = 'quire:block-usage';

export function loadBlockUsage(): BlockUsage {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(USAGE_KEY) ?? '{}');
    // Anything but a record of counts (an old shape, a stray value) reads as no history.
    return stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as BlockUsage)
      : {};
  } catch {
    return {};
  }
}

export function recordBlockUsage(id: BlockId): void {
  try {
    const usage = loadBlockUsage();
    usage[id] = (usage[id] ?? 0) + 1;
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
  } catch {
    // Storage unavailable (private mode): ranking just falls back to the default order.
  }
}
