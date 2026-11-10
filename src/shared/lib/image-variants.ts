/**
 * Uploaded photos come in up to three sizes: the full one (at most 2048px on its long edge) and
 * smaller copies next to it, named `photo-640w.jpg`, `photo-1280w.jpg`. Images record which
 * copies exist (`variants`) and their full size, so pages can pick the right file and keep
 * their space while loading.
 */
export const VARIANT_WIDTHS = [640, 1280] as const;

export const variantUrl = (src: string, width: number) =>
  src.replace(/(\.[a-z0-9]+)$/i, `-${width}w$1`);

/** The smaller copies worth making for an image this wide. */
export const variantWidthsFor = (width: number) => VARIANT_WIDTHS.filter((w) => w < width);

/** Whole, positive pixel counts only (attributes come from stored documents). */
const pixels = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 20000
    ? value
    : null;

export type ImageSize = { width: number | null; height: number | null; srcSet: string | undefined };

/**
 * Size and `srcset` for an image node's attributes; nothing when they're missing or odd. `src`
 * is the address as stored; `address` turns it (and each smaller copy's) into the one pages use
 * (straight to storage, say).
 */
export function imageSize(
  attrs: Record<string, unknown> | undefined,
  src: string,
  address: (stored: string) => string = (stored) => stored,
): ImageSize {
  const width = pixels(attrs?.width);
  const height = pixels(attrs?.height);
  const variants = Array.isArray(attrs?.variants)
    ? attrs.variants.map(pixels).filter((w): w is number => w !== null && (!width || w < width))
    : [];
  const srcSet =
    width && variants.length > 0 && /\.[a-z0-9]+$/i.test(src)
      ? [
          ...variants.map((w) => `${address(variantUrl(src, w))} ${w}w`),
          `${address(src)} ${width}w`,
        ].join(', ')
      : undefined;
  return { width, height: width ? height : null, srcSet };
}
