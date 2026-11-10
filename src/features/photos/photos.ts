import type { JSONContent } from '@tiptap/core';

import { carouselRatio, photoPostFromDoc, splitPost } from '@features/editor/photo-doc';
import type { PostPhotos } from '@features/posts/types';
import { imageSize } from '@shared/lib/image-variants';

/**
 * A photo post's photos and description as pages show them; null when it has no photos.
 * `address` gives each stored photo (and its smaller copies) the address pages use: a public
 * post's straight from storage (publicPhotoUrl), a Friends post's by a link of its own
 * (features/media/signed.ts); without it, their /media addresses.
 */
export function photosFromDoc(
  doc: JSONContent,
  { address = (src: string) => src }: { address?: (src: string) => string } = {},
): PostPhotos | null {
  const post = photoPostFromDoc(doc);
  const items = post.photos.flatMap((photo) => {
    if (!/^(https?:\/\/|\/media\/)/.test(photo.src)) return [];
    const src = address(photo.src);
    const size = imageSize(photo, photo.src, address);
    return [
      {
        src,
        alt: photo.alt,
        width: size.width,
        height: size.height,
        srcSet: size.srcSet,
        ...(photo.preview ? { preview: photo.preview } : {}),
        ...(post.frame !== 'original' ? { focus: photo.focus ?? { x: 50, y: 50 } } : {}),
      },
    ];
  });
  if (items.length === 0) return null;
  return {
    items,
    ratio: carouselRatio(items[0], post.frame),
    fill: post.frame !== 'original',
    description: post.description,
    body: splitPost(doc).body,
    count: items.length,
  };
}
