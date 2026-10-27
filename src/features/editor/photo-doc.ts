import type { JSONContent } from '@tiptap/core';

import { variantUrl } from '@shared/lib/image-variants';

/**
 * A post's photos live in one gallery block at the start of its document; everything after is
 * its text. A post with a gallery is a photo post (shown as a carousel, the text under it as its
 * description); the database derives the format from that. Images inside the text of an article
 * are ordinary image blocks and stay where they are.
 */
export type Photo = {
  /** Stable while the composer reorders photos (not stored). */
  key: string;
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
  variants: number[];
};

export const MAX_PHOTOS = 20;
/** The longest alt text a photo takes. */
export const MAX_ALT = 500;

/** A smaller copy of a photo when one exists (thumbnails, the editor's preview). */
export const copyOf = (photo: Photo, width: number) =>
  photo.variants.includes(width) ? variantUrl(photo.src, width) : photo.src;
export const GALLERY = 'gallery';

let nextKey = 0;
export const photoKey = () => `photo-${nextKey++}`;

const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;

function photoFrom(attrs: Record<string, unknown>): Photo | null {
  if (typeof attrs.src !== 'string' || !attrs.src) return null;
  return {
    key: photoKey(),
    src: attrs.src,
    alt: typeof attrs.alt === 'string' ? attrs.alt : '',
    width: whole(attrs.width),
    height: whole(attrs.height),
    variants: Array.isArray(attrs.variants)
      ? attrs.variants.map(whole).filter((w): w is number => w !== null)
      : [],
  };
}

/** A post's photos and the rest of it (the text, as the editor holds it). */
export function splitPost(doc: JSONContent): { photos: Photo[]; body: JSONContent } {
  const blocks = doc.content ?? [];
  const gallery = blocks.find((node) => node.type === GALLERY);
  const listed = Array.isArray(gallery?.attrs?.photos) ? gallery.attrs.photos : [];
  return {
    photos: listed.flatMap((attrs: Record<string, unknown>) => photoFrom(attrs) ?? []),
    body: { type: 'doc', content: blocks.filter((node) => node.type !== GALLERY) },
  };
}

/** The stored document: the gallery first (when there are photos), then the text. */
export function joinPost(body: JSONContent, photos: Photo[]): JSONContent {
  const text = (body.content ?? []).filter((node) => node.type !== GALLERY);
  const gallery: JSONContent[] = photos.length
    ? [
        {
          type: GALLERY,
          attrs: {
            photos: photos.map(({ src, alt, width, height, variants }) => ({
              src,
              alt,
              width,
              height,
              variants,
            })),
          },
        },
      ]
    : [];
  const content = [...gallery, ...text];
  return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] };
}

/** The plain text of a block: text nodes, line breaks as newlines, list items as bullets. */
function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    return (node.content ?? [])
      .map(
        (item, index) =>
          `${node.type === 'orderedList' ? `${index + 1}.` : '•'} ${textOf(item).trim()}`,
      )
      .join('\n');
  }
  return (node.content ?? []).map(textOf).join('');
}

/** Text as readers see it in a feed: paragraphs separated by a blank line. */
export function plainText(doc: JSONContent): string {
  return (doc.content ?? [])
    .filter((node) => node.type !== GALLERY)
    .map((node) => textOf(node).trim())
    .filter(Boolean)
    .join('\n\n');
}

/**
 * A photo post's description needs about a sentence, so a carousel isn't sent out with "k" under
 * it: this many characters, spaces not counted. The database checks the same (posts_say_enough).
 */
export const MIN_DESCRIPTION_CHARS = 30;
const SPACES = /[\s\u00a0\u2007\u202f\u200b\ufeff]/gu;

/** The characters in a document's text, spaces not counted (code points, as Postgres counts). */
export function textChars(doc: JSONContent): number {
  const walk = (node: JSONContent): number =>
    node.type === 'text'
      ? [...(node.text ?? '').replace(SPACES, '')].length
      : (node.content ?? []).reduce((sum, child) => sum + walk(child), 0);
  return walk(doc);
}

/** A photo post as feeds show it: its photos, and its text as the description. */
export function photoPostFromDoc(doc: JSONContent): { description: string; photos: Photo[] } {
  const { photos, body } = splitPost(doc);
  return { description: plainText(body), photos };
}

/** Paragraphs from text: a blank line starts a new one, a single newline is a line break. */
export function paragraphs(text: string): JSONContent[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => ({
      type: 'paragraph',
      content: block
        .split('\n')
        .flatMap((line, index) => [
          ...(index > 0 ? [{ type: 'hardBreak' }] : []),
          ...(line ? [{ type: 'text', text: line }] : []),
        ]),
    }));
}

/** A photo post from plain parts (sample content, tests). */
export function docFromPhotoPost(post: { description: string; photos: Photo[] }): JSONContent {
  return joinPost({ type: 'doc', content: paragraphs(post.description) }, post.photos);
}

/**
 * The shape all of a post's photos share in a carousel: the first photo's, kept between portrait
 * (4:5) and wide (2:1), so the frame doesn't change while swiping. Photos of another shape (or
 * taller than the frame can be) show whole inside it, the space beside them in their own colors.
 */
export function carouselRatio(first: { width: number | null; height: number | null } | undefined) {
  const ratio = first?.width && first.height ? first.width / first.height : 4 / 3;
  return Math.min(2, Math.max(4 / 5, ratio));
}

/**
 * The frame's size for a shape: the column's full width, but never taller than a share of the
 * screen (`--photo-cap`: 70% on wide screens, 75% on phones), so a photo fits without scrolling.
 * When the screen caps the height, the frame keeps its shape and gets narrower (centered), so the
 * first photo always fills it; only photos of another shape show colored sides.
 */
export function frameStyle(ratio: number) {
  return {
    aspectRatio: ratio,
    width: '100%',
    maxWidth: `calc(var(--photo-cap, 70vh) * ${ratio})`,
    marginInline: 'auto',
  };
}
