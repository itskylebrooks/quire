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
  /** A few pixels of it, as a PNG data address: shown, blurred, while the photo loads. */
  preview?: string;
  /**
   * Where the frame sits on it when the post crops to a shape (`frame` other than original):
   * percentages from the left and top, as `object-position` takes them. The middle by default.
   */
  focus?: { x: number; y: number };
};

/**
 * The shape a post's photos share: the first photo's own (kept between 4:5 and 2:1, each photo
 * shown whole), or one chosen for the post, which every photo fills, cropped where it sits.
 */
export type PhotoFrame = 'original' | 'portrait' | 'square';
export const PHOTO_FRAMES: readonly PhotoFrame[] = ['original', 'portrait', 'square'];
const FRAME_RATIOS: Record<Exclude<PhotoFrame, 'original'>, number> = {
  portrait: 4 / 5,
  square: 1,
};

/** A stored preview, only if it's what uploads make: a small PNG, nothing else. */
const PREVIEW = /^data:image\/png;base64,[A-Za-z0-9+/]{16,2000}={0,2}$/;

const percent = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(100, Math.max(0, value)) * 10) / 10
    : null;

export const MAX_PHOTOS = 20;
/** The longest alt text a photo takes. */
export const MAX_ALT = 500;

/** A smaller copy of a photo when one exists (thumbnails, the editor's preview). */
export const smallerCopy = (photo: Photo, width: number) =>
  photo.variants.includes(width) ? variantUrl(photo.src, width) : photo.src;
export const GALLERY = 'gallery';

let nextKey = 0;
export const photoKey = () => `photo-${nextKey++}`;

const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;

/** A stored focus, kept to the photo (0 to 100 each way); nothing when it's missing or odd. */
function focusFrom(value: unknown): Photo['focus'] {
  if (!value || typeof value !== 'object') return undefined;
  const { x, y } = value as Record<string, unknown>;
  const fx = percent(x);
  const fy = percent(y);
  return fx === null || fy === null ? undefined : { x: fx, y: fy };
}

function photoFrom(attrs: Record<string, unknown>): Photo | null {
  if (typeof attrs.src !== 'string' || !attrs.src) return null;
  const focus = focusFrom(attrs.focus);
  return {
    key: photoKey(),
    src: attrs.src,
    alt: typeof attrs.alt === 'string' ? attrs.alt : '',
    width: whole(attrs.width),
    height: whole(attrs.height),
    variants: Array.isArray(attrs.variants)
      ? attrs.variants.map(whole).filter((w): w is number => w !== null)
      : [],
    ...(typeof attrs.preview === 'string' && PREVIEW.test(attrs.preview)
      ? { preview: attrs.preview }
      : {}),
    ...(focus ? { focus } : {}),
  };
}

/** A stored frame; anything else is the photos' own shape. */
export const frameFrom = (value: unknown): PhotoFrame =>
  value === 'portrait' || value === 'square' ? value : 'original';

/** A post's photos, the frame they share, and the rest of it (the text, as the editor holds it). */
export function splitPost(doc: JSONContent): {
  photos: Photo[];
  frame: PhotoFrame;
  body: JSONContent;
} {
  const blocks = doc.content ?? [];
  const gallery = blocks.find((node) => node.type === GALLERY);
  const listed = Array.isArray(gallery?.attrs?.photos) ? gallery.attrs.photos : [];
  return {
    photos: listed.flatMap((attrs: Record<string, unknown>) => photoFrom(attrs) ?? []),
    frame: frameFrom(gallery?.attrs?.frame),
    body: { type: 'doc', content: blocks.filter((node) => node.type !== GALLERY) },
  };
}

/**
 * The stored document: the gallery first (when there are photos), then the text. The frame is
 * stored only when one was chosen, and a photo's focus only where the frame crops.
 */
export function joinPost(
  body: JSONContent,
  photos: Photo[],
  frame: PhotoFrame = 'original',
): JSONContent {
  const text = (body.content ?? []).filter((node) => node.type !== GALLERY);
  const gallery: JSONContent[] = photos.length
    ? [
        {
          type: GALLERY,
          attrs: {
            ...(frame !== 'original' ? { frame } : {}),
            photos: photos.map(({ src, alt, width, height, variants, preview, focus }) => ({
              src,
              alt,
              width,
              height,
              variants,
              ...(preview ? { preview } : {}),
              ...(focus && frame !== 'original' ? { focus } : {}),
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

/** A photo post as feeds show it: its photos, their frame, and its text as the description. */
export function photoPostFromDoc(doc: JSONContent): {
  description: string;
  photos: Photo[];
  frame: PhotoFrame;
} {
  const { photos, frame, body } = splitPost(doc);
  return { description: plainText(body), photos, frame };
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
 * The shape all of a post's photos share in a carousel, so the frame doesn't change while
 * swiping: the chosen frame's, or else the first photo's, kept between portrait (4:5) and wide
 * (2:1). In the first photo's shape, photos of another shape (or taller than the frame can be)
 * show whole inside it, the space beside them in their own colors; in a chosen one, every photo
 * fills it.
 */
export function carouselRatio(
  first: { width: number | null; height: number | null } | undefined,
  frame: PhotoFrame = 'original',
) {
  if (frame !== 'original') return FRAME_RATIOS[frame];
  const ratio = first?.width && first.height ? first.width / first.height : 4 / 3;
  return Math.min(2, Math.max(4 / 5, ratio));
}

/**
 * How far a photo reaches past a frame it fills, as a share of the frame each way: what dragging
 * it can use. A photo wider than the frame overflows sideways, a taller one up and down.
 */
export function photoOverflow(
  photo: { width: number | null; height: number | null },
  ratio: number,
): { x: number; y: number } {
  if (!photo.width || !photo.height) return { x: 0, y: 0 };
  const own = photo.width / photo.height;
  return own > ratio ? { x: own / ratio - 1, y: 0 } : { x: 0, y: ratio / own - 1 };
}

/**
 * A photo's focus after dragging it by (dx, dy), as shares of the frame's width and height:
 * dragging right shows more of its left, so the focus moves the other way, by as much of the
 * photo's overflow as the drag covered.
 */
export function moveFocus(
  focus: { x: number; y: number },
  drag: { dx: number; dy: number },
  reach: { x: number; y: number },
): { x: number; y: number } {
  const clamp = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
  return {
    x: reach.x > 0 ? clamp(focus.x - (drag.dx / reach.x) * 100) : focus.x,
    y: reach.y > 0 ? clamp(focus.y - (drag.dy / reach.y) * 100) : focus.y,
  };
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
