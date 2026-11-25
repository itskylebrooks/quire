'use client';

import { variantUrl, variantWidthsFor } from './image-variants';
import { PRIVATE_BUCKET, PUBLIC_BUCKET, mediaUrl } from './media-path';
import { createSupabaseBrowserClient } from './supabase/browser';
import { timedOut } from './supabase/upload-timeout';

/** What gets stored, by type. HEIC (iPhone photos) is accepted and stored as JPEG. */
const TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const HEIC = /^image\/hei[cf]$|\.hei[cf]$/i;
const ACCEPT = [...Object.keys(TYPES), 'image/heic', 'image/heif', '.heic', '.heif'].join(',');
const MAX_BYTES = 10 * 1024 * 1024;

/** Why an upload failed: an Errors message key. */
export type UploadError =
  | 'imageType'
  | 'imageSize'
  | 'imageHeic'
  | 'imageUnreadable'
  | 'uploadsUnavailable'
  | 'signInToUpload'
  | 'uploadFailed'
  | 'uploadTimedOut';

export type UploadedImage = {
  url: string;
  width: number | null;
  height: number | null;
  /** Widths of the smaller copies stored next to it (see image-variants.ts). */
  variants: number[];
  /** A few of its pixels, for while it loads (photos only; see `previewOf`). */
  preview?: string;
};

/** Images wider or taller than this are scaled down before upload; pages never need more. */
const MAX_EDGE = 2048;

type Prepared = {
  file: File;
  width: number | null;
  height: number | null;
  variants: Array<{ width: number; file: File }>;
  preview?: string;
};

/** How many pixels a preview has along its long edge: enough for its colors, a few hundred bytes. */
const PREVIEW_EDGE = 10;

/**
 * The photo in a handful of pixels, as a PNG data address stored with it: pages paint it,
 * blurred, in the photo's frame until the photo itself arrives, so nothing shows an empty box.
 */
function previewOf(source: Source): string | undefined {
  const scale = PREVIEW_EDGE / Math.max(source.width, source.height);
  const width = Math.max(1, Math.round(source.width * scale));
  const canvas = scaled(source, width, 'srgb');
  try {
    return canvas?.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

const isHeic = (file: File) => HEIC.test(file.type) || HEIC.test(file.name);

/** Something to draw from: the decoded photo, or a canvas it was drawn into. */
type Source = ImageBitmap | HTMLCanvasElement;

/**
 * Photos from recent phones are in Display P3, wider than sRGB: drawn through an sRGB canvas,
 * their deepest reds, greens and sunsets come out flatter. A P3 canvas keeps them, where the
 * browser has one; the file then carries its color profile (see `hasColorProfile`).
 */
const WIDE: PredefinedColorSpace = 'display-p3';

function surface(width: number, height: number, colorSpace: PredefinedColorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { colorSpace });
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

/** Whether this browser draws in P3 (one that doesn't quietly hands back an sRGB canvas). */
function drawsWide(): boolean {
  try {
    const context = document.createElement('canvas').getContext('2d', { colorSpace: WIDE });
    return context?.getContextAttributes?.().colorSpace === WIDE;
  } catch {
    return false;
  }
}

/**
 * The photo drawn `width` wide. Halved step by step on the way down: one jump from a 4000px
 * photo to 640px samples too few of its pixels, which leaves edges jagged and fine detail
 * shimmering, whatever the smoothing.
 */
function scaled(source: Source, width: number, colorSpace: PredefinedColorSpace) {
  let from: Source = source;
  let w = source.width;
  let h = source.height;
  const height = Math.max(1, Math.round((source.height * width) / source.width));
  while (w > width * 2) {
    w = Math.ceil(w / 2);
    h = Math.ceil(h / 2);
    const step = surface(w, h, colorSpace);
    if (!step) return null;
    step.context.drawImage(from, 0, 0, w, h);
    from = step.canvas;
  }
  const out = surface(width, height, colorSpace);
  if (!out) return null;
  out.context.drawImage(from, 0, 0, width, height);
  return out.canvas;
}

/**
 * Whether an encoded image carries a color profile (JPEG's ICC_PROFILE segment, PNG's iCCP
 * chunk, WebP's ICCP chunk). Without one, P3 colors would be read as sRGB: too loud.
 */
export async function hasColorProfile(blob: Blob): Promise<boolean> {
  const head = new TextDecoder('latin1').decode(await blob.slice(0, 65536).arrayBuffer());
  return /ICC_PROFILE|iCCP|ICCP/.test(head);
}

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, type === 'image/png' ? undefined : 0.86),
  );

async function encode(
  source: Source,
  width: number,
  type: string,
  name: string,
  colorSpace: PredefinedColorSpace,
) {
  const canvas = scaled(source, width, colorSpace);
  if (!canvas) return null;
  const blob = await toBlob(canvas, type);
  return blob ? new File([blob], `${name}.${TYPES[type]}`, { type }) : null;
}

/**
 * Shrink a photo to fit MAX_EDGE, make smaller copies, and re-encode them all. Drawing through
 * a canvas drops every byte that isn't pixels: camera metadata, and with it the place the photo
 * was taken. That's why an image the browser can't draw is refused rather than uploaded as it
 * is. GIFs are the exception: a canvas would freeze them, and the format has no camera
 * metadata.
 */
export async function prepareImage(
  file: File,
  { sizes = true }: { sizes?: boolean } = {},
): Promise<Prepared | { error: UploadError }> {
  const heic = isHeic(file);
  if (!heic && !TYPES[file.type]) return { error: 'imageType' };
  if (typeof createImageBitmap !== 'function') {
    return file.type === 'image/gif'
      ? { file, width: null, height: null, variants: [] }
      : { error: 'imageUnreadable' };
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // Most browsers outside Apple's can't read HEIC.
    return { error: heic ? 'imageHeic' : 'imageUnreadable' };
  }
  try {
    if (file.type === 'image/gif') {
      return { file, width: bitmap.width, height: bitmap.height, variants: [] };
    }
    const type =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const name = file.name.replace(/\.[^.]+$/, '') || 'image';
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    let colorSpace: PredefinedColorSpace = drawsWide() ? WIDE : 'srgb';
    let full = await encode(bitmap, width, type, name, colorSpace);
    // A browser that draws in P3 but doesn't say so in the file: sRGB after all.
    if (full && colorSpace === WIDE && !(await hasColorProfile(full))) {
      colorSpace = 'srgb';
      full = await encode(bitmap, width, type, name, colorSpace);
    }
    if (!full) return { error: 'imageUnreadable' };
    const variants: Prepared['variants'] = [];
    if (sizes) {
      for (const w of variantWidthsFor(width)) {
        const copy = await encode(bitmap, w, type, `${name}-${w}w`, colorSpace);
        if (copy) variants.push({ width: w, file: copy });
      }
    }
    return {
      file: full,
      width,
      height: Math.max(1, Math.round(bitmap.height * scale)),
      variants,
      ...(sizes ? { preview: previewOf(bitmap) } : {}),
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Eight random hex digits for a file name. Not crypto.randomUUID: browsers have it only on
 * https and localhost, so a phone trying a development server over Wi-Fi couldn't upload.
 */
const randomSuffix = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/**
 * Upload to the public images bucket under the user's own folder, with smaller copies beside it
 * unless `sizes` is false (avatars, link previews), or with `private` to the private bucket, for
 * a post that's for friends: its photos are never public, not even before it goes out. Returns
 * its address and size: a Quire /media address for anything in a post (it follows the post's
 * audience, see features/media/settle.ts), the plain public one for an avatar.
 */
export async function uploadImage(
  input: File,
  options: { sizes?: boolean; avatar?: boolean; private?: boolean } = {},
): Promise<UploadedImage | { error: UploadError }> {
  const prepared = await prepareImage(input, options);
  if ('error' in prepared) return prepared;
  const ext = TYPES[prepared.file.type];
  if (!ext) return { error: 'imageType' };
  if (prepared.file.size > MAX_BYTES) return { error: 'imageSize' };
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { error: 'uploadsUnavailable' };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'signInToUpload' };

  const path = `${auth.user.id}/${Date.now().toString(36)}-${randomSuffix()}.${ext}`;
  const bucket = options.private && !options.avatar ? PRIVATE_BUCKET : PUBLIC_BUCKET;
  const put = (at: string, file: File) =>
    supabase.storage
      .from(bucket)
      .upload(at, file, { contentType: file.type, cacheControl: '31536000' });
  const results = await Promise.all([
    put(path, prepared.file),
    ...prepared.variants.map((variant) => put(variantUrl(path, variant.width), variant.file)),
  ]);
  const failed = results[0]!.error;
  if (failed) return { error: timedOut(failed) ? 'uploadTimedOut' : 'uploadFailed' };
  // A copy that didn't make it is simply left out; the full image still works everywhere.
  const variants = prepared.variants
    .filter((_, index) => !results[index + 1]!.error)
    .map((variant) => variant.width);
  return {
    url: options.avatar
      ? supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl
      : mediaUrl(path),
    width: prepared.width,
    height: prepared.height,
    variants,
    ...(prepared.preview ? { preview: prepared.preview } : {}),
  };
}

/** Open the file picker and resolve with the chosen files (none if canceled). */
export function pickImageFiles({ multiple = false } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.multiple = multiple;
    // In the page while the picker is open, out of sight: Safari on iPhone never tells an input
    // that isn't in the page which photos were chosen, so nothing would happen.
    input.hidden = true;
    const done = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.onchange = () => done([...(input.files ?? [])]);
    input.oncancel = () => done([]);
    document.body.append(input);
    input.click();
  });
}

/** Open the file picker for one image; null if canceled. */
export async function pickImageFile(): Promise<File | null> {
  return (await pickImageFiles())[0] ?? null;
}

/** Whether a dropped or pasted file looks like an image Quire takes (HEIC included). */
export const looksLikeImage = (file: File) => file.type.startsWith('image/') || isHeic(file);
